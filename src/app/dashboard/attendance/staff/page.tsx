import type { Metadata } from 'next'

import { brand, pageTitle } from '@/brand'
import { Badge, Card, CardHeader } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Field } from '@/components/ui/field'
import { requireAcademicTenant } from '@/lib/tenant'
import { ActionForm } from '@/app/dashboard/setup/action-form'
import {
  ATTENDANCE_STATUSES,
  getStaffAttendanceRegister,
  listStaffForAttendance,
  saveStaffAttendanceAction,
} from '@/app/dashboard/attendance/actions'

export const metadata: Metadata = {
  title: pageTitle('Staff Attendance'),
}

export const dynamic = 'force-dynamic'

const todayInSchool = (): string =>
  new Intl.DateTimeFormat('en-CA', { timeZone: brand.timezone }).format(new Date())

const statusLabel = (status: string): string =>
  status.charAt(0).toUpperCase() + status.slice(1)

export default async function StaffAttendancePage({
  searchParams,
}: {
  searchParams: Promise<{ date?: string }>
}) {
  const { tenant } = await requireAcademicTenant()
  const params = await searchParams

  const selectedDate = params.date ?? todayInSchool()

  const [staff, register] = await Promise.all([
    listStaffForAttendance(tenant),
    getStaffAttendanceRegister(tenant, selectedDate),
  ])

  const counts = register.rows.reduce<Record<string, number>>((sum, row) => {
    sum[row.status] = (sum[row.status] ?? 0) + 1
    return sum
  }, {})

  if (staff.length === 0) {
    return (
      <Card>
        <CardHeader title="Staff Attendance" subtitle={tenant.name} />
        <div className="p-5">
          <p className="text-sm text-muted-foreground">
            No staff members found in this school. Add staff under Setup → Teachers first.
          </p>
        </div>
      </Card>
    )
  }

  return (
    <div className="mx-auto max-w-5xl space-y-5">
      <Card>
        <CardHeader title="Staff Attendance" subtitle={tenant.name} />
        <div className="space-y-5 p-5">
          <form method="get" className="flex flex-wrap items-end gap-3">
            <Field label="Date" htmlFor="staffAttendanceDate">
              <input
                id="staffAttendanceDate"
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

          <div className="flex flex-wrap items-center gap-2">
            <span className="text-sm font-medium">{selectedDate}</span>
            {ATTENDANCE_STATUSES.map((status) => (
              <Badge key={status} className={counts[status] ? undefined : 'opacity-50'}>
                {statusLabel(status)} {counts[status] ?? 0}
              </Badge>
            ))}
          </div>

          <ActionForm
            action={saveStaffAttendanceAction}
            submitLabel="Save register"
            pendingLabel="Saving register"
            successText="Staff attendance saved."
            resetOnSuccess={false}
            labels={{ date: 'Date' }}
          >
            <input type="hidden" name="date" value={selectedDate} />

            <div className="overflow-x-auto rounded-xl border border-line">
              <table className="w-full border-collapse text-sm">
                <thead>
                  <tr className="bg-surface text-left text-[12px] font-medium text-muted">
                    <th className="px-3 py-2.5">Staff</th>
                    <th className="px-3 py-2.5">Role</th>
                    <th className="px-3 py-2.5">Status</th>
                    <th className="px-3 py-2.5">Reason / note</th>
                  </tr>
                </thead>
                <tbody>
                  {register.rows.map((row) => (
                    <tr key={row.staffId} className="border-t border-line">
                      <th scope="row" className="px-3 py-2 text-left font-normal text-ink">
                        {row.staffName}
                      </th>
                      <td className="px-3 py-2 text-[12px] text-muted">{row.staffRole}</td>
                      <td className="px-3 py-2">
                        <select
                          name={`status_${row.staffId}`}
                          defaultValue={row.status}
                          aria-label={`Attendance for ${row.staffName}`}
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
                          name={`reason_${row.staffId}`}
                          defaultValue={row.reason ?? ''}
                          placeholder="Optional"
                          aria-label={`Reason for ${row.staffName}`}
                          className="h-9 w-full rounded-lg border border-line bg-surface px-2 text-sm"
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </ActionForm>
        </div>
      </Card>
    </div>
  )
}
