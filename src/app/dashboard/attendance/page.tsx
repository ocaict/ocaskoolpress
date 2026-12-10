import type { Metadata } from 'next'

import { brand, pageTitle } from '@/brand'
import { Badge, Card, CardHeader } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Field } from '@/components/ui/field'
import { requireAcademicTenant } from '@/lib/tenant'
import { ActionForm } from '@/app/dashboard/setup/action-form'
import {
  ATTENDANCE_STATUSES,
  getAttendanceRegister,
  listAttendanceArms,
  saveAttendanceAction,
} from './actions'

export const metadata: Metadata = {
  title: pageTitle('Attendance'),
}

export const dynamic = 'force-dynamic'

const todayInSchool = (): string =>
  new Intl.DateTimeFormat('en-CA', { timeZone: brand.timezone }).format(new Date())

const statusLabel = (status: string): string =>
  status.charAt(0).toUpperCase() + status.slice(1)

export default async function AttendancePage({
  searchParams,
}: {
  searchParams: Promise<{ arm?: string; date?: string }>
}) {
  const { tenant } = await requireAcademicTenant()
  const arms = await listAttendanceArms(tenant)
  const params = await searchParams

  const selectedArm = params.arm ?? arms[0]?.id ?? ''
  const selectedDate = params.date ?? todayInSchool()
  const register = selectedArm
    ? await getAttendanceRegister(tenant, selectedArm, selectedDate)
    : null

  const counts = (register?.rows ?? []).reduce<Record<string, number>>((sum, row) => {
    sum[row.status] = (sum[row.status] ?? 0) + 1
    return sum
  }, {})

  return (
    <div className="mx-auto max-w-5xl space-y-5">
      <Card>
        <CardHeader title="Attendance" subtitle={tenant.name} />
        <div className="space-y-5 p-5">
          <form method="get" className="flex flex-wrap items-end gap-3">
            <Field label="Class arm" htmlFor="attendanceArm">
              <select
                id="attendanceArm"
                name="arm"
                defaultValue={selectedArm}
                className="h-10 w-auto min-w-[14rem] rounded-xl border border-line bg-surface px-3 text-sm"
              >
                {arms.map((arm) => (
                  <option key={arm.id} value={arm.id}>
                    {arm.className} {arm.armName}
                  </option>
                ))}
              </select>
            </Field>

            <Field label="Date" htmlFor="attendanceDate">
              <input
                id="attendanceDate"
                name="date"
                type="date"
                defaultValue={selectedDate}
                className="h-10 rounded-xl border border-line bg-surface px-3 text-sm"
              />
            </Field>

            <Button type="submit" variant="secondary">
              Open register
            </Button>
          </form>

          {arms.length === 0 ? (
            <p className="text-sm text-muted">
              Add a class and an arm under Setup → Classes &amp; arms first.
            </p>
          ) : register === null ? (
            <p className="text-sm text-muted">That class arm does not exist in this school.</p>
          ) : register.rows.length === 0 ? (
            <p className="text-sm text-muted">
              No students are in {register.armLabel} yet. Add them under Setup → Students.
            </p>
          ) : (
            <>
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-sm font-medium">{register.armLabel}</span>
                <span className="text-sm text-muted">· {selectedDate}</span>
                {ATTENDANCE_STATUSES.map((status) => (
                  <Badge key={status} className={counts[status] ? undefined : 'opacity-50'}>
                    {statusLabel(status)} {counts[status] ?? 0}
                  </Badge>
                ))}
              </div>

              <ActionForm
                action={saveAttendanceAction}
                submitLabel="Save register"
                pendingLabel="Saving register"
                successText="Register saved."
                resetOnSuccess={false}
                labels={{ armId: 'Class arm', date: 'Date' }}
              >
                <input type="hidden" name="armId" value={selectedArm} />
                <input type="hidden" name="date" value={selectedDate} />

                <div className="overflow-x-auto rounded-xl border border-line">
                  <table className="w-full border-collapse text-sm">
                    <thead>
                      <tr className="bg-surface text-left text-[12px] font-medium text-muted">
                        <th className="px-3 py-2.5">Student</th>
                        <th className="px-3 py-2.5">Status</th>
                        <th className="px-3 py-2.5">Reason / note</th>
                      </tr>
                    </thead>
                    <tbody>
                      {register.rows.map((row) => (
                        <tr key={row.studentId} className="border-t border-line">
                          <th scope="row" className="px-3 py-2 text-left font-normal text-ink">
                            {row.studentName}
                          </th>
                          <td className="px-3 py-2">
                            <select
                              name={`status_${row.studentId}`}
                              defaultValue={row.status}
                              aria-label={`Attendance for ${row.studentName}`}
                              className="h-9 rounded-lg border border-line bg-surface px-2 text-sm"
                            >
                              {ATTENDANCE_STATUSES.map((status) => (
                                <option key={status} value={status}>
                                  {statusLabel(status)}
                                </option>
                              ))}
                            </select>
                          </td>
                          <td className="px-3 py-2">
                            <input
                              name={`reason_${row.studentId}`}
                              defaultValue={row.reason ?? ''}
                              placeholder="Optional"
                              aria-label={`Reason for ${row.studentName}`}
                              className="h-9 w-full rounded-lg border border-line bg-surface px-2 text-sm"
                            />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </ActionForm>
            </>
          )}
        </div>
      </Card>
    </div>
  )
}
