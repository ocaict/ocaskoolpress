'use client'

import { useCallback, useMemo, useRef, useState } from 'react'
import { Check, Loader2, TriangleAlert } from 'lucide-react'

import { cn } from '@/lib/utils'
import { saveMarkCellAction, bulkFillColumnAction, type MarkGridData } from '../actions'

/** Keyed as `${studentId}:${componentId}`. */
type CellKey = string
const keyOf = (studentId: string, componentId: string): CellKey => `${studentId}:${componentId}`

type Props = {
  data: MarkGridData
}

/**
 * A mark entry sheet for one exam subject: students down, components across.
 *
 * Keyboard-first, because a teacher enters a whole class in one sitting:
 *   ↑ ↓ ← →   move between cells
 *   Enter      save the cell and drop to the next student in the same column
 *   Tab        save and move right, like a spreadsheet
 *
 * Every cell saves on its own and shows its own state, so a slow mark never
 * blocks the rest of the sheet and nothing is lost on reload.
 */
export function MarkGrid({ data }: Props) {
  const { components, students } = data

  const [values, setValues] = useState<Record<CellKey, string>>(() => {
    const initial: Record<CellKey, string> = {}
    for (const student of students) {
      for (const component of components) {
        const cell = data.marks[student.id]?.[component.id]
        initial[keyOf(student.id, component.id)] =
          cell && !cell.isExempt && cell.score !== null ? String(cell.score) : ''
      }
    }
    return initial
  })

  const [exempt, setExempt] = useState<Record<string, boolean>>(() => {
    const initial: Record<string, boolean> = {}
    for (const student of students) {
      const cells = data.marks[student.id]
      if (!cells) continue
      // Exempt only when every component of the row says so.
      const any = components.length > 0 && components.every((component) => cells[component.id]?.isExempt)
      if (any) initial[student.id] = true
    }
    return initial
  })

  const [status, setStatus] = useState<Record<CellKey, 'saving' | 'saved' | 'error'>>({})
  const [messages, setMessages] = useState<Record<CellKey, string>>({})
  const [bulk, setBulk] = useState<Record<string, string>>({})
  const [bulkBusy, setBulkBusy] = useState<string | null>(null)
  const gridRef = useRef<HTMLTableSectionElement>(null)

  const moveFocus = useCallback((studentIndex: number, componentIndex: number) => {
    const row = gridRef.current?.querySelectorAll<HTMLTableRowElement>('tr')[studentIndex]
    const inputs = row?.querySelectorAll<HTMLInputElement>('input[data-mark]')
    inputs?.[componentIndex]?.focus()
    inputs?.[componentIndex]?.select()
  }, [])

  const persist = useCallback(
    async (studentId: string, componentId: string, raw: string) => {
      const cell = keyOf(studentId, componentId)
      const component = components.find((c) => c.id === componentId)
      const cap = component?.weight ?? 100
      const trimmed = raw.trim()

      // An empty box clears the cell: it means "not entered yet", not zero.
      if (trimmed === '') {
        setStatus((prev) => ({ ...prev, [cell]: 'saving' }))
        const result = await saveMarkCellAction({
          examSubjectId: data.examSubjectId,
          studentId,
          componentId,
          score: null,
          isExempt: false,
        })
        setStatus((prev) => ({ ...prev, [cell]: result.ok ? 'saved' : 'error' }))
        if (!result.ok) setMessages((prev) => ({ ...prev, [cell]: result.message ?? 'Could not save.' }))
        return
      }

      if (!/^\d+$/.test(trimmed)) {
        setStatus((prev) => ({ ...prev, [cell]: 'error' }))
        setMessages((prev) => ({ ...prev, [cell]: 'Whole numbers only.' }))
        return
      }

      const score = Number.parseInt(trimmed, 10)
      if (score > cap) {
        setStatus((prev) => ({ ...prev, [cell]: 'error' }))
        setMessages((prev) => ({ ...prev, [cell]: `Maximum is ${cap}.` }))
        return
      }

      setStatus((prev) => ({ ...prev, [cell]: 'saving' }))
      const result = await saveMarkCellAction({
        examSubjectId: data.examSubjectId,
        studentId,
        componentId,
        score,
        isExempt: false,
      })

      setStatus((prev) => ({ ...prev, [cell]: result.ok ? 'saved' : 'error' }))
      setMessages((prev) => {
        const next = { ...prev }
        if (result.ok) delete next[cell]
        else next[cell] = result.message ?? 'Could not save.'
        return next
      })
    },
    [components, data.examSubjectId]
  )

  const toggleExempt = useCallback(
    async (studentId: string) => {
      const next = !exempt[studentId]
      setExempt((prev) => ({ ...prev, [studentId]: next }))

      setValues((prev) => {
        const copy = { ...prev }
        for (const component of components) copy[keyOf(studentId, component.id)] = ''
        return copy
      })

      for (const component of components) {
        const cell = keyOf(studentId, component.id)
        setStatus((prev) => ({ ...prev, [cell]: 'saving' }))
        const result = await saveMarkCellAction({
          examSubjectId: data.examSubjectId,
          studentId,
          componentId: component.id,
          score: null,
          isExempt: next,
        })
        setStatus((prev) => ({ ...prev, [cell]: result.ok ? 'saved' : 'error' }))
      }
    },
    [components, data.examSubjectId, exempt]
  )

  const fillColumn = useCallback(
    async (componentId: string) => {
      const raw = (bulk[componentId] ?? '').trim()
      const component = components.find((c) => c.id === componentId)
      if (raw === '' || !component) return

      setBulkBusy(componentId)
      const score = Number.parseInt(raw, 10)
      const result = await bulkFillColumnAction({
        examSubjectId: data.examSubjectId,
        componentId,
        studentIds: students.map((student) => student.id),
        score,
      })
      setBulkBusy(null)

      if (result.ok) {
        setValues((prev) => {
          const copy = { ...prev }
          for (const student of students) copy[keyOf(student.id, componentId)] = String(score)
          return copy
        })
      }
    },
    [bulk, components, data.examSubjectId, students]
  )

  const rowTotals = useMemo(() => {
    const totals: Record<string, number> = {}
    for (const student of students) {
      totals[student.id] = components.reduce((sum, component) => {
        const raw = values[keyOf(student.id, component.id)]
        const parsed = raw ? Number.parseInt(raw, 10) : 0
        return sum + (Number.isFinite(parsed) ? parsed : 0)
      }, 0)
    }
    return totals
  }, [components, students, values])

  const enteredCount = Object.values(status).filter((state) => state === 'saved').length
  const totalPotential = components.reduce((sum, component) => sum + component.weight, 0)

  if (students.length === 0) {
    return (
      <p className="rounded-xl border border-line bg-surface px-4 py-6 text-center text-sm text-muted">
        Add students before entering marks.
      </p>
    )
  }

  if (components.length === 0) {
    return (
      <p className="rounded-xl border border-line bg-surface px-4 py-6 text-center text-sm text-muted">
        This school has no exam components yet. Set them up under Grading first.
      </p>
    )
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-3 text-[12px] text-muted">
        <span>
          {students.length} students × {components.length} components · out of {totalPotential}
        </span>
        {enteredCount > 0 ? (
          <span className="inline-flex items-center gap-1 font-medium text-success">
            <Check className="h-3.5 w-3.5" strokeWidth={3} />
            {enteredCount} saved this session
          </span>
        ) : null}
      </div>

      <div className="overflow-x-auto rounded-xl border border-line">
        <table className="w-full border-collapse text-sm">
          <thead>
            <tr className="bg-surface">
              <th className="sticky left-0 z-10 min-w-[190px] bg-surface px-3 py-2.5 text-left text-[12px] font-medium text-muted">
                Student
              </th>
              {components.map((component) => (
                <th key={component.id} className="px-3 py-2.5 text-center text-[12px] font-medium text-muted">
                  <div>{component.name}</div>
                  <div className="font-normal opacity-70">out of {component.weight}</div>
                  <div className="mt-1.5 flex items-center gap-1">
                    <input
                      type="number"
                      inputMode="numeric"
                      min={0}
                      max={component.weight}
                      value={bulk[component.id] ?? ''}
                      onChange={(event) =>
                        setBulk((prev) => ({ ...prev, [component.id]: event.target.value }))
                      }
                      placeholder="fill"
                      aria-label={`Fill every ${component.name} score`}
                      className="h-7 w-14 rounded-lg border border-line bg-canvas px-1.5 text-center text-[12px] text-ink focus:border-primary focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => fillColumn(component.id)}
                      disabled={bulkBusy === component.id}
                      className="rounded-lg border border-line px-1.5 py-1 text-[11px] font-medium text-ink transition hover:border-primary hover:text-primary disabled:opacity-50"
                    >
                      {bulkBusy === component.id ? '…' : 'All'}
                    </button>
                  </div>
                </th>
              ))}
              <th className="px-3 py-2.5 text-center text-[12px] font-medium text-muted">No exam</th>
              <th className="px-3 py-2.5 text-center text-[12px] font-medium text-muted">Total</th>
            </tr>
          </thead>
          <tbody ref={gridRef}>
            {students.map((student, studentIndex) => {
              const isExempt = exempt[student.id] === true
              return (
                <tr key={student.id} className="border-t border-line">
                  <th
                    scope="row"
                    className={cn(
                      'sticky left-0 z-10 min-w-[190px] bg-canvas px-3 py-1.5 text-left font-normal text-ink',
                      isExempt && 'text-muted line-through'
                    )}
                  >
                    {student.name}
                  </th>

                  {components.map((component, componentIndex) => {
                    const cell = keyOf(student.id, component.id)
                    const state = status[cell]
                    return (
                      <td key={component.id} className="px-1.5 py-1">
                        <div className="relative">
                          <input
                            data-mark
                            type="number"
                            inputMode="numeric"
                            min={0}
                            max={component.weight}
                            value={values[cell] ?? ''}
                            disabled={isExempt}
                            aria-label={`${student.name} ${component.name}`}
                            aria-invalid={state === 'error'}
                            onChange={(event) =>
                              setValues((prev) => ({ ...prev, [cell]: event.target.value }))
                            }
                            onBlur={(event) => {
                              if (!isExempt) void persist(student.id, component.id, event.target.value)
                            }}
                            onKeyDown={(event) => {
                              if (event.key === 'Enter') {
                                event.preventDefault()
                                void persist(student.id, component.id, event.currentTarget.value)
                                const next = studentIndex + 1
                                if (next < students.length) moveFocus(next, componentIndex)
                              } else if (event.key === 'ArrowDown') {
                                event.preventDefault()
                                void persist(student.id, component.id, event.currentTarget.value)
                                if (studentIndex + 1 < students.length) moveFocus(studentIndex + 1, componentIndex)
                              } else if (event.key === 'ArrowUp') {
                                event.preventDefault()
                                if (studentIndex > 0) moveFocus(studentIndex - 1, componentIndex)
                              } else if (event.key === 'ArrowRight' && event.currentTarget.selectionStart === event.currentTarget.value.length) {
                                event.preventDefault()
                                if (componentIndex + 1 < components.length) moveFocus(studentIndex, componentIndex + 1)
                              } else if (event.key === 'ArrowLeft' && event.currentTarget.selectionStart === 0) {
                                event.preventDefault()
                                if (componentIndex > 0) moveFocus(studentIndex, componentIndex - 1)
                              }
                            }}
                            className={cn(
                              'h-9 w-full min-w-[68px] rounded-lg border bg-surface px-2 text-center text-sm text-ink',
                              'transition focus:outline-none focus:ring-2 focus:ring-primary/15',
                              'disabled:bg-canvas disabled:text-muted [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none',
                              state === 'error'
                                ? 'border-danger focus:border-danger'
                                : 'border-line focus:border-primary'
                            )}
                          />
                          {state === 'saving' ? (
                            <Loader2 className="pointer-events-none absolute right-1 top-2.5 h-3.5 w-3.5 animate-spin text-muted" />
                          ) : null}
                          {state === 'error' ? (
                            <span title={messages[cell]}>
                              <TriangleAlert className="pointer-events-none absolute right-1 top-2.5 h-3.5 w-3.5 text-danger" />
                            </span>
                          ) : null}
                        </div>
                        {messages[cell] ? (
                          <p className="mt-0.5 text-center text-[10px] leading-tight text-danger">
                            {messages[cell]}
                          </p>
                        ) : null}
                      </td>
                    )
                  })}

                  <td className="px-2 py-1 text-center">
                    <input
                      type="checkbox"
                      checked={isExempt}
                      onChange={() => void toggleExempt(student.id)}
                      aria-label={`${student.name} has no exam`}
                      className="h-4 w-4 rounded border-line text-primary focus:ring-primary/20"
                    />
                  </td>

                  <td className="px-3 py-1.5 text-center text-sm font-medium text-ink tabular-nums">
                    {isExempt ? '—' : rowTotals[student.id]}
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>

      <p className="text-[11px] leading-relaxed text-muted">
        Enter a whole number and press Enter to save and move to the next student. An empty cell means
        the mark is not entered yet. Use <strong className="font-medium text-ink">All</strong> to fill
        a whole column at once.
      </p>
    </div>
  )
}
