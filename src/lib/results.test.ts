import { describe, it, expect, beforeEach } from 'vitest'
import {
  computeSubjectResult,
  computeClassResult,
  computePositions,
  overallRemarkFn,
  gradeFromBands,
  ComponentResult,
  SubjectResult,
  StudentResult,
} from './results'

const SCHOOL_COMPONENTS = [
  { id: 'CA1', name: 'CA1', weight: 20 },
  { id: 'CA2', name: 'CA2', weight: 20 },
  { id: 'Exam', name: 'Exam', weight: 60 },
]

const STUDENTS = [
  { id: 's1', name: 'Alice' },
  { id: 's2', name: 'Bob' },
  { id: 's3', name: 'Charlie' },
  { id: 's4', name: 'Dorothy' },
]

describe('Phase 6 — Results Compute Engine', () => {
  describe('gradeFromBands', () => {
    it('should return A1 for 75+', () => {
      const result = gradeFromBands(75)
      expect(result.grade).toBe('A1')
      expect(result.remark).toBe('Excellent')
    })

    it('should return B2 for 70-74', () => {
      const result = gradeFromBands(72)
      expect(result.grade).toBe('B2')
      expect(result.remark).toBe('Very good')
    })

    it('should return F9 for below 40', () => {
      const result = gradeFromBands(35)
      expect(result.grade).toBe('F9')
      expect(result.remark).toBe('Fail')
    })

    it('should return F9 for 0', () => {
      const result = gradeFromBands(0)
      expect(result.grade).toBe('F9')
      expect(result.remark).toBe('Fail')
    })

    it('should use a school-supplied grading scheme instead of the default', () => {
      const bands = [
        { label: 'A', minScore: 80, maxScore: 100, remark: 'Excellent' },
        { label: 'B', minScore: 60, maxScore: 79, remark: 'Good' },
        { label: 'F', minScore: 0, maxScore: 59, remark: 'Fail' },
      ]

      expect(gradeFromBands(85, bands)).toEqual({ grade: 'A', remark: 'Excellent' })
      expect(gradeFromBands(65, bands)).toEqual({ grade: 'B', remark: 'Good' })
      expect(gradeFromBands(40, bands)).toEqual({ grade: 'F', remark: 'Fail' })
    })
  })

  describe('computeSubjectResult', () => {
    it('should compute correct totals when all marks entered', () => {
      // CA1=15/20, CA2=18/20, Exam=45/60 → total=78/100 → 78%
      const marks = new Map([
        ['CA1', { score: 15, isExempt: false }],
        ['CA2', { score: 18, isExempt: false }],
        ['Exam', { score: 45, isExempt: false }],
      ])

      const result = computeSubjectResult('sub1', 'Mathematics', ['CA1', 'CA2', 'Exam'], SCHOOL_COMPONENTS, marks)

      expect(result.totalScore).toBe(78)
      expect(result.totalMax).toBe(100)
      expect(result.percentage).toBe(78)
      expect(result.grade).toBe('A1')
      expect(result.gradeRemark).toBe('Excellent')
      expect(result.components.length).toBe(3)
    })

    it('should handle exempt marks correctly', () => {
      // CA1=15/20 (entered), CA2=exempt, Exam=45/60
      const marks = new Map([
        ['CA1', { score: 15, isExempt: false }],
        ['CA2', { score: null, isExempt: true }],
        ['Exam', { score: 45, isExempt: false }],
      ])

      const result = computeSubjectResult('sub1', 'Maths', ['CA1', 'CA2', 'Exam'], SCHOOL_COMPONENTS, marks)

      // CA2 exempt → excluded: totalScore = 15 + 45 = 60, totalMax = 20 + 60 = 80 → 75%
      expect(result.totalScore).toBe(60)
      expect(result.totalMax).toBe(80)
      expect(result.percentage).toBe(75)
      expect(result.grade).toBe('A1')
    })

    it('should handle missing marks (no row) as 0 with full weight', () => {
      // Only CA1 entered (15/20), CA2 and Exam missing (no rows)
      const marks = new Map([
        ['CA1', { score: 15, isExempt: false }],
        // CA2 and Exam have no entries → marked as missing → score 0, full weight
      ])

      const result = computeSubjectResult('sub1', 'Maths', ['CA1', 'CA2', 'Exam'], SCHOOL_COMPONENTS, marks)

      // Missing marks count as 0 with full weight: totalScore = 15 + 0 + 0 = 15, totalMax = 20 + 20 + 60 = 100 → 15%
      expect(result.totalScore).toBe(15)
      expect(result.totalMax).toBe(100)
      expect(result.percentage).toBe(15)
    })

    it('should return F9 when percentage below 40', () => {
      const marks = new Map([
        ['CA1', { score: 10, isExempt: false }],
        ['CA2', { score: 5, isExempt: false }],
        ['Exam', { score: 20, isExempt: false }],
      ])

      const result = computeSubjectResult('sub1', 'Maths', ['CA1', 'CA2', 'Exam'], SCHOOL_COMPONENTS, marks)

      expect(result.totalScore).toBe(35)
      expect(result.totalMax).toBe(100)
      expect(result.percentage).toBe(35)
      expect(result.grade).toBe('F9')
      expect(result.gradeRemark).toBe('Fail')
    })

    it('should grade with a school-supplied band scheme', () => {
      const marks = new Map([
        ['CA1', { score: 15, isExempt: false }],
        ['CA2', { score: 18, isExempt: false }],
        ['Exam', { score: 45, isExempt: false }],
      ])
      const bands = [
        { label: 'A', minScore: 80, maxScore: 100, remark: 'Excellent' },
        { label: 'B', minScore: 70, maxScore: 79, remark: 'Good' },
        { label: 'F', minScore: 0, maxScore: 69, remark: 'Fail' },
      ]

      const result = computeSubjectResult(
        'sub1',
        'Maths',
        ['CA1', 'CA2', 'Exam'],
        SCHOOL_COMPONENTS,
        marks,
        bands
      )

      expect(result.percentage).toBe(78)
      expect(result.grade).toBe('B')
      expect(result.gradeRemark).toBe('Good')
    })
  })

  describe('computePositions', () => {
    it('should assign 1,1,3 positions for tied scores', () => {
      const scores = [
        { studentId: 's1', score: 95 },
        { studentId: 's2', score: 95 },
        { studentId: 's3', score: 80 },
        { studentId: 's4', score: 70 },
      ]
      const positions = computePositions(scores)

      expect(positions.get('s1')).toBe(1)
      expect(positions.get('s2')).toBe(1)
      expect(positions.get('s3')).toBe(3)
      expect(positions.get('s4')).toBe(4)
    })

    it('should assign equal positions for all same scores', () => {
      const scores = [
        { studentId: 's1', score: 100 },
        { studentId: 's2', score: 100 },
        { studentId: 's3', score: 100 },
      ]
      const positions = computePositions(scores)

      expect(positions.get('s1')).toBe(1)
      expect(positions.get('s2')).toBe(1)
      expect(positions.get('s3')).toBe(1)
    })

    it('should handle single student', () => {
      const scores = [{ studentId: 's1', score: 85 }]
      const positions = computePositions(scores)
      expect(positions.get('s1')).toBe(1)
    })
  })

  describe('computeClassResult', () => {
    it('should compute overall results with correct positions', () => {
      // Simplest case: 3 students, 1 subject each
      const examSubjects = [{ id: 'sub1', subjectName: 'Maths', componentIds: ['CA1', 'CA2', 'Exam'] }]

      // All marks entered perfectly
      const marks = new Map([
        ['sub1', new Map([
          // Alice (s1): CA1=15, CA2=18, Exam=45 → total=78
          ['s1', new Map([['CA1', { score: 15, isExempt: false }], ['CA2', { score: 18, isExempt: false }], ['Exam', { score: 45, isExempt: false }]])],
          // Bob (s2): CA1=12, CA2=15, Exam=50 → total=77
          ['s2', new Map([['CA1', { score: 12, isExempt: false }], ['CA2', { score: 15, isExempt: false }], ['Exam', { score: 50, isExempt: false }]])],
          // Charlie (s3): CA1=10, CA2=12, Exam=40 → total=62
          ['s3', new Map([['CA1', { score: 10, isExempt: false }], ['CA2', { score: 12, isExempt: false }], ['Exam', { score: 40, isExempt: false }]])],
        ])],
      ])

      const result = computeClassResult(examSubjects, SCHOOL_COMPONENTS, marks, [
        { id: 's1', name: 'Alice' },
        { id: 's2', name: 'Bob' },
        { id: 's3', name: 'Charlie' },
      ])

      expect(result.students.length).toBe(3)
      expect(result.subjectsCount).toBe(1)

      // Positions: Alice 78 > Bob 77 > Charlie 62 → 1, 2, 3
      expect(result.students[0].position).toBe(1) // Alice
      expect(result.students[1].position).toBe(2) // Bob
      expect(result.students[2].position).toBe(3) // Charlie

      expect(result.students[0].overallTotalScore).toBe(78)
      expect(result.students[1].overallTotalScore).toBe(77)
      expect(result.students[2].overallTotalScore).toBe(62)

      expect(result.students[0].averagePct).toBe(78)
      expect(result.students[1].averagePct).toBe(77)
      expect(result.students[2].averagePct).toBe(62)
    })

    it('should handle all-exempt students correctly', () => {
      const examSubjects = [{ id: 'sub1', subjectName: 'Maths', componentIds: ['CA1', 'CA2', 'Exam'] }]

      const marks = new Map([
        ['sub1', new Map([
          ['s1', new Map([['CA1', { score: null, isExempt: true }], ['CA2', { score: null, isExempt: true }], ['Exam', { score: null, isExempt: true }]])],
          ['s2', new Map([['CA1', { score: null, isExempt: true }], ['CA2', { score: null, isExempt: true }], ['Exam', { score: null, isExempt: true }]])],
          ['s3', new Map([['CA1', { score: null, isExempt: true }], ['CA2', { score: null, isExempt: true }], ['Exam', { score: null, isExempt: true }]])],
        ])],
      ])

      const result = computeClassResult(examSubjects, SCHOOL_COMPONENTS, marks, [
        { id: 's1', name: 'Alice' },
        { id: 's2', name: 'Bob' },
        { id: 's3', name: 'Charlie' },
      ])

      // All exempt → totalScore = 0, totalMax = 0 → averagePct = 0 → F9
      expect(result.students.every((s) => s.overallTotalScore === 0)).toBe(true)
      expect(result.students.every((s) => s.averagePct === 0)).toBe(true)
    })

    it('should handle missing marks (no rows) as 0 with weight', () => {
      const examSubjects = [{ id: 'sub1', subjectName: 'Maths', componentIds: ['CA1', 'CA2', 'Exam'] }]

      // Alice: only CA1 entered (15), CA2 and Exam missing → no rows
      // Missing = score 0, weight counts → totalScore = 15, totalMax = 100 → 15%
      const marks = new Map([
        ['sub1', new Map([
          ['s1', new Map([['CA1', { score: 15, isExempt: false }]])],
          ['s2', new Map()],
          ['s3', new Map()],
        ])],
      ])

      const result = computeClassResult(examSubjects, SCHOOL_COMPONENTS, marks, [
        { id: 's1', name: 'Alice' },
        { id: 's2', name: 'Bob' },
        { id: 's3', name: 'Charlie' },
      ])

      // Alice: 15/100 → 15%, averagePct 15, position based on totalScore (15 vs 0 vs 0) → 1
      expect(result.students[0].overallTotalScore).toBe(15)
      expect(result.students[0].averagePct).toBe(15)
      // Bob and Charlie have 0 marks → totalScore 0 → lower than Alice
      expect(result.students[1].overallTotalScore).toBe(0)
      expect(result.students[2].overallTotalScore).toBe(0)
      // Alice should be position 1
      expect(result.students[0].position).toBe(1)
    })

    it('should rank overall position by percentage, not raw total', () => {
      const examSubjects = [
        { id: 'sub1', subjectName: 'Maths', componentIds: ['CA1', 'CA2', 'Exam'] },
        { id: 'sub2', subjectName: 'English', componentIds: ['CA1', 'CA2', 'Exam'] },
      ]

      // Alice sat only Maths, and scored full marks there. Bob sat both papers
      // and therefore has a much larger raw total, but a lower average.
      const marks = new Map<
        string,
        Map<string, Map<string, { score: number | null; isExempt: boolean }>>
      >([
        [
          'sub1',
          new Map<string, Map<string, { score: number | null; isExempt: boolean }>>([
            [
              's1',
              new Map<string, { score: number | null; isExempt: boolean }>([
                ['CA1', { score: 20, isExempt: false }],
                ['CA2', { score: 20, isExempt: false }],
                ['Exam', { score: 60, isExempt: false }],
              ]),
            ],
            [
              's2',
              new Map<string, { score: number | null; isExempt: boolean }>([
                ['CA1', { score: 18, isExempt: false }],
                ['CA2', { score: 18, isExempt: false }],
                ['Exam', { score: 50, isExempt: false }],
              ]),
            ],
          ]),
        ],
        [
          'sub2',
          new Map<string, Map<string, { score: number | null; isExempt: boolean }>>([
            [
              's1',
              new Map<string, { score: number | null; isExempt: boolean }>([
                ['CA1', { score: null, isExempt: true }],
                ['CA2', { score: null, isExempt: true }],
                ['Exam', { score: null, isExempt: true }],
              ]),
            ],
            [
              's2',
              new Map<string, { score: number | null; isExempt: boolean }>([
                ['CA1', { score: 15, isExempt: false }],
                ['CA2', { score: 15, isExempt: false }],
                ['Exam', { score: 50, isExempt: false }],
              ]),
            ],
          ]),
        ],
      ])

      const result = computeClassResult(
        examSubjects,
        SCHOOL_COMPONENTS,
        marks,
        [
          { id: 's1', name: 'Alice' },
          { id: 's2', name: 'Bob' },
        ]
      )

      const alice = result.students.find((student) => student.studentId === 's1')!
      const bob = result.students.find((student) => student.studentId === 's2')!

      expect(alice.overallTotalScore).toBeLessThan(bob.overallTotalScore)
      expect(alice.averagePct).toBe(100)
      expect(bob.averagePct).toBe(83)
      expect(alice.position).toBe(1)
      expect(bob.position).toBe(2)
    })

    it('should rank subject position by percentage, not raw total', () => {
      const examSubjects = [
        { id: 'sub1', subjectName: 'Maths', componentIds: ['CA1', 'CA2', 'Exam'] },
      ]

      // Alice: CA2 exempt, so 50/80 = 62.5% (rounded to 63).
      // Bob: full paper, 55/100 = 55%. Bob has more raw marks but a worse
      // percentage, so Alice must come first.
      const marks = new Map<
        string,
        Map<string, Map<string, { score: number | null; isExempt: boolean }>>
      >([
        [
          'sub1',
          new Map<string, Map<string, { score: number | null; isExempt: boolean }>>([
            [
              's1',
              new Map<string, { score: number | null; isExempt: boolean }>([
                ['CA1', { score: 20, isExempt: false }],
                ['CA2', { score: null, isExempt: true }],
                ['Exam', { score: 30, isExempt: false }],
              ]),
            ],
            [
              's2',
              new Map<string, { score: number | null; isExempt: boolean }>([
                ['CA1', { score: 10, isExempt: false }],
                ['CA2', { score: 10, isExempt: false }],
                ['Exam', { score: 35, isExempt: false }],
              ]),
            ],
          ]),
        ],
      ])

      const result = computeClassResult(examSubjects, SCHOOL_COMPONENTS, marks, [
        { id: 's1', name: 'Alice' },
        { id: 's2', name: 'Bob' },
      ])

      const alice = result.students.find((student) => student.studentId === 's1')!
      const bob = result.students.find((student) => student.studentId === 's2')!

      expect(bob.overallTotalScore).toBeGreaterThan(alice.overallTotalScore)
      expect(alice.subjects[0].position).toBe(1)
      expect(bob.subjects[0].position).toBe(2)
      expect(result.subjectPositions.get('sub1')?.get('s1')).toBe(1)
    })
  })

  describe('overallRemarkFn', () => {
    it('should map grades to remarks', () => {
      expect(overallRemarkFn('A1')).toBe('Excellent')
      expect(overallRemarkFn('B2')).toBe('Very good')
      expect(overallRemarkFn('F9')).toBe('Fail')
      expect(overallRemarkFn('?')).toBe('No grade available')
    })
  })
})