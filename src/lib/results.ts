/** Pure compute engine for Phase 6 — Results computation & report cards.
 *
 * Inputs are fully typed and dependency-free (no DB, no auth). All arithmetic
 * is deterministic and testable. Tie handling uses the 1,1,3 pattern:
 * tied students share a position, and the next distinct score skips to
 * position = previous + number of tied students.
 *
 * Design decisions:
 * - Missing marks (no result row) → score = 0, weight counts toward total → drags average down.
 * - Exempt marks (isExempt = true, score = null) → score = 0, weight = 0 → excluded entirely.
 * - Whole-number marks only; scores outside [0, component.weight] are clamped by the caller.
 */

import { DEFAULT_BANDS } from '@/lib/academics'

/** A school's configured grade boundary. */
export type GradeBand = {
  label: string
  minScore: number
  maxScore: number
  remark?: string | null
}

/** One component's score info for a student. */
export type ComponentResult = {
  componentId: string
  componentName: string
  weight: number
  score: number | null
  isExempt: boolean
}

/** Per-subject result for one student. */
export type SubjectResult = {
  subjectId: string
  subjectName: string
  components: ComponentResult[]
  totalScore: number
  totalMax: number
  percentage: number
  grade: string
  gradeRemark: string
  position: number | null
}

/** Per-student overall result across all subjects in an exam. */
export type StudentResult = {
  studentId: string
  studentName: string
  subjects: SubjectResult[]
  overallTotalScore: number
  overallTotalMax: number
  averagePct: number
  position: number | null
  overallGrade: string
  overallRemark: string
  subjectsEntered: number
  subjectsExpected: number
  allSubjectsEntered: boolean
}

/** Per-exam class result — aggregates every student. */
export type ClassResult = {
  students: StudentResult[]
  subjectPositions: Map<string, Map<string, number>>
  studentsAllSubjects: number
  subjectsCount: number
}

export function gradeFromBands(
  percentage: number,
  bands: GradeBand[] = DEFAULT_BANDS
): { grade: string; remark: string } {
  const ordered = [...bands].sort((a, b) => b.minScore - a.minScore)
  for (const band of ordered) {
    if (percentage >= band.minScore && percentage <= band.maxScore) {
      return { grade: band.label, remark: band.remark ?? 'Fail' }
    }
  }
  return { grade: 'F9', remark: 'Fail' }
}

/** Compute subject-level result for one student in one exam subject. */
export function computeSubjectResult(
  subjectId: string,
  subjectName: string,
  componentIds: string[],
  components: { id: string; name: string; weight: number }[],
  marks: Map<string, { score: number | null; isExempt: boolean }>, // componentId → {score, isExempt}
  bands: GradeBand[] = DEFAULT_BANDS
): SubjectResult {
  const componentResults: ComponentResult[] = []

  for (const compId of componentIds) {
    const comp = components.find((c) => c.id === compId)
    if (!comp) continue

    const mark = marks.get(comp.id)
    const isExempt = mark?.isExempt ?? false
    const rawScore = mark?.score ?? null

    // Exempt → 0 score, 0 weight (excluded entirely)
    // Missing (no mark) → score 0, full weight (counts as 0, drags average down)
    const weight = isExempt ? 0 : comp.weight
    const score = (isExempt || rawScore === null) ? (isExempt ? null : 0) : rawScore

    componentResults.push({
      componentId: comp.id,
      componentName: comp.name,
      weight,
      score,
      isExempt,
    })
  }

  // Compute totals: only non-exempt components count
  let totalScore = 0
  let totalMax = 0
  for (const comp of componentResults) {
    if (!comp.isExempt) {
      totalScore += comp.score ?? 0
      totalMax += comp.weight
    }
  }

  const percentage = totalMax > 0 ? Math.round((totalScore / totalMax) * 100) : 0
  const { grade, remark } = gradeFromBands(percentage, bands)

  return {
    subjectId,
    subjectName,
    components: componentResults,
    totalScore,
    totalMax,
    percentage,
    grade,
    gradeRemark: remark,
    position: null,
  }
}

/** Compute the position for each student in a list using 1,1,3 tie handling.
 *  Returns a Map<studentId, position>.
 *  Scores are compared by a numeric value (higher = better = lower position).
 */
export function computePositions(
  studentScores: { studentId: string; score: number }[]
): Map<string, number> {
  const result = new Map<string, number>()
  if (studentScores.length === 0) return result

  // Sort descending by score
  const sorted = [...studentScores].sort((a, b) => b.score - a.score)

  // Assign positions: 1,1,3 pattern
  let currentScore: number | null = null
  let positionForScore: number | null = null
  let higherCount = 0

  for (let i = 0; i < sorted.length; i += 1) {
    const student = sorted[i]
    if (student.score !== currentScore) {
      // New score: position = number of strictly higher scores + 1
      higherCount = i // all previous students have higher scores
      positionForScore = higherCount + 1
      currentScore = student.score
    }
    result.set(student.studentId, positionForScore!)
  }

  return result
}

/** Compute per-student overall results for one exam. */
export function computeClassResult(
  examSubjects: { id: string; subjectName: string; componentIds: string[] }[],
  components: { id: string; name: string; weight: number }[],
  // marks: examSubjectId → studentId → (componentId → {score, isExempt})
  marks: Map<string, Map<string, Map<string, { score: number | null; isExempt: boolean }>>>,
  studentList: { id: string; name: string }[],
  bands: GradeBand[] = DEFAULT_BANDS
): ClassResult {
  const subjectsCount = examSubjects.length

  // Compute subject results for every student
  const students: StudentResult[] = studentList.map((student) => {
    const studentId = student.id

    const subjects: SubjectResult[] = examSubjects.map((subj) => {
      const subjMarks = marks.get(subj.id)?.get(studentId) || new Map()
      const compIds = subj.componentIds.length > 0
        ? subj.componentIds
        : components.map((c) => c.id)

      return computeSubjectResult(
        subj.id,
        subj.subjectName,
        compIds,
        components,
        subjMarks,
        bands
      )
    })

    // Compute overall totals
    let overallTotalScore = 0
    let overallTotalMax = 0
    let subjectsEntered = 0
    for (const subj of subjects) {
      overallTotalScore += subj.totalScore
      overallTotalMax += subj.totalMax
      if (subj.totalMax > 0) subjectsEntered += 1
    }

    // Average percentage (2 decimal places)
    const averagePct = overallTotalMax > 0
      ? Math.round((overallTotalScore / overallTotalMax) * 100 * 100) / 100
      : 0

    const { grade: overallGrade, remark: overallRemark } = gradeFromBands(averagePct, bands)

    return {
      studentId: student.id,
      studentName: student.name,
      subjects,
      overallTotalScore,
      overallTotalMax,
      averagePct,
      position: null,
      overallGrade,
      overallRemark,
      subjectsEntered,
      subjectsExpected: subjectsCount,
      allSubjectsEntered: subjectsCount > 0 && subjectsEntered >= subjectsCount,
    }
  })

  // Assign overall positions (1,1,3 pattern) by percentage, not raw marks.
  // Two students with different exempt components must be compared on the
  // proportion of the paper they actually sat.
  const overallPositions = computePositions(
    students.map((s) => ({ studentId: s.studentId, score: s.averagePct }))
  )
  for (const student of students) {
    student.position = overallPositions.get(student.studentId) ?? null
  }

  // Assign subject positions (1,1,3 pattern) per subject
  const subjectPositions = new Map<string, Map<string, number>>()
  for (const subj of examSubjects) {
    const subjScores = students.map((s) => {
      const subjResult = s.subjects.find((sr) => sr.subjectId === subj.id)
      return { studentId: s.studentId, score: subjResult?.percentage ?? 0 }
    })
    const subjPositions = computePositions(subjScores)
    subjectPositions.set(subj.id, subjPositions)
    // Also set position on the SubjectResult
    for (const student of students) {
      const subjResult = student.subjects.find((sr) => sr.subjectId === subj.id)
      if (subjResult) {
        subjResult.position = subjPositions.get(student.studentId) ?? null
      }
    }
  }

  // Count students who have marks in all expected subjects
  const studentsAllSubjects = students.filter((s) => s.allSubjectsEntered).length

  return {
    students,
    subjectPositions,
    studentsAllSubjects,
    subjectsCount,
  }
}

/** Auto-remark for overall average (reuses gradeFromBands remark). */
export function overallRemarkFn(grade: string, bands: GradeBand[] = DEFAULT_BANDS): string {
  if (grade === '?') return 'No grade available'
  const band = bands.find((b) => b.label === grade)
  return band?.remark ?? 'Fail'
}

/** Render a report card HTML string for one student + exam.
 *  Print-friendly A4 CSS; no external dependencies.
 */
export function renderReportCardHTML({
  student,
  examName,
  className,
  session,
  termNumber,
  subjects,
  overallTotalScore,
  overallTotalMax,
  averagePct,
  overallGrade,
  overallRemark,
  position,
  teacherComment,
  principalComment,
  gradingBands,
}: {
  student: { id: string; name: string; admissionNumber?: string }
  examName: string
  className: string
  session: string
  termNumber: number
  subjects: SubjectResult[]
  overallTotalScore: number
  overallTotalMax: number
  averagePct: number
  overallGrade: string
  overallRemark: string
  position: number | null
  teacherComment?: string
  principalComment?: string
  gradingBands?: { label: string; minScore: number; maxScore: number; remark: string }[]
}): string {
  const bands = gradingBands || [...DEFAULT_BANDS].sort((a, b) => b.minScore - a.minScore)
  const totalMax = overallTotalMax || 100

  // Build grading key HTML
  const gradingKey = bands.map((band) => {
    return `<span class="band">${band.label}: ${band.minScore}–${band.maxScore}</span>`
  }).join(' ')

  // Build subject table rows
  const subjectRows = subjects.map((subj) => {
    const pos = subj.position !== null ? subj.position : '—'
    const componentCells = subj.components.map((comp) => {
      return `<td>${comp.score === null ? '' : comp.score}</td>`
    }).join('')
    return `
      <tr>
        <td>${subj.subjectName}</td>
        ${componentCells}
        <td>${subj.totalScore}/${subj.totalMax}</td>
        <td class="grade-cell">${subj.grade}</td>
        <td>${pos}</td>
      </tr>
    `
  }).join('')

  // Build component header cells (use first subject's components, or default)
  const componentHeaders = subjects.length > 0
    ? subjects[0].components.map((comp) => `<th>${comp.componentName}</th>`).join('')
    : ''

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Report Card - ${student.name}</title>
  <style>
    @page { size: A4; margin: 1.5cm; }
    body { font-family: system-ui, -apple-system, sans-serif; margin: 0; padding: 0; color: #333; font-size: 11px; }
    .card { max-width: 210mm; min-height: 297mm; padding: 0.5rem; box-sizing: border-box; }
    .header { text-align: center; margin-bottom: 1rem; }
    .school-name { font-size: 1.5rem; font-weight: bold; margin-bottom: 0.2rem; }
    .school-motto { font-size: 0.8rem; color: #666; margin-top: 0.2rem; }
    .student-info { margin: 0.8rem 0; text-align: center; }
    .student-name { font-size: 1.2rem; font-weight: bold; margin-bottom: 0.2rem; }
    .student-details { font-size: 0.8rem; color: #666; }
    .exam-info { margin: 0.8rem 0; padding-bottom: 0.8rem; border-bottom: 1px solid #eee; }
    .subject-table { width: 100%; border-collapse: collapse; margin: 0.8rem 0; }
    .subject-table th, .subject-table td { border: 1px solid #ddd; padding: 0.3rem; text-align: center; font-size: 0.75rem; }
    .subject-table th { background-color: #f8f8f8; }
    .grade-cell { font-weight: bold; }
    .total-row { font-weight: bold; margin-top: 0.8rem; }
    .remarks { margin-top: 0.8rem; padding-top: 0.8rem; border-top: 1px solid #eee; font-size: 0.8rem; }
    .signature { margin-top: 1.5rem; text-align: center; font-size: 0.8rem; }
    .qr-section { margin: 1.5rem 0; text-align: center; font-size: 0.7rem; color: #666; }
    .grading-key { margin: 0.8rem 0; font-size: 0.7rem; }
    .band { display: inline-block; margin: 0 0.3rem; }
  </style>
</head>
<body>
  <div class="card">
    <div class="header">
      <div class="school-name">${examName}</div>
      <div class="school-motto">${examName || 'OCASKoolPress'}</div>
    </div>

    <div class="student-info">
      <div class="student-name">${student.name}</div>
      ${student.admissionNumber ? `<div class="student-details">Adm: ${student.admissionNumber}</div>` : ''}
      <div class="student-details">Class: ${className} | Term: T${termNumber} (${session})</div>
    </div>

    <div class="exam-info">
      <div>Exam: ${examName}</div>
      ${session ? `<div>Session: ${session}</div>` : ''}
    </div>

    <table class="subject-table">
      <thead>
        <tr>
          <th>Subject</th>
          ${componentHeaders}
          <th>Total</th>
          <th>Grade</th>
          <th>Position</th>
        </tr>
      </thead>
      <tbody>
        ${subjectRows}
      </tbody>
    </table>

    <div class="total-row">
      <div>Overall: ${overallTotalScore}/${overallTotalMax}</div>
      <div>Average: ${averagePct}%</div>
      <div>Position: ${position !== null ? position : '—'}</div>
      <div class="grade-cell">${overallGrade}</div>
    </div>

    <div class="remarks">
      <strong>Teacher Comment:</strong> ${teacherComment || '(no comment)'}
      <br>
      <strong>Principal Comment:</strong> ${principalComment || '(no comment)'}
    </div>

    <div class="signature">
      <div>Teacher: _________________</div>
      <div>Principal: _________________</div>
    </div>

    <div class="qr-section">
      <strong>Verification:</strong> Scan QR or visit /verify with token
      <br>
      <small>Token embedded in QR code printed on card</small>
    </div>

    <div class="grading-key">
      ${gradingKey}
    </div>
  </div>
</body>
</html>`
}