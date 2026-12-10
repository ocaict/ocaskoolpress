import type { Metadata } from 'next'

import { pageTitle } from '@/brand'
import { Badge, Card, CardHeader } from '@/components/ui/card'
import { Field } from '@/components/ui/field'
import { requireAcademicTenant } from '@/lib/tenant'

import {
  listTeacherDashboardArms,
  listTeacherRecentExams,
  type TeacherArm,
} from './actions'

export const metadata: Metadata = {
  title: pageTitle('Teacher Dashboard'),
}

export const dynamic = 'force-dynamic'

export default async function TeacherDashboardPage() {
  const { user, tenant } = await requireAcademicTenant()

  // Only teachers land here; admins go to the main dashboard.
  if (user.role !== 'teacher') {
    return null
  }

  const [arms, recentExams] = await Promise.all([
    listTeacherDashboardArms(tenant, user.id),
    listTeacherRecentExams(tenant, user.id),
  ])

  return (
    <div className="mx-auto max-w-5xl space-y-6 p-4 sm:p-6">
      <Card>
        <CardHeader
          title="Teacher Dashboard"
          subtitle={`${tenant.name} · ${user.name}`}
        />
        <div className="p-4">
          {arms.length === 0 ? (
            <div className="space-y-2">
              <p className="text-sm text-muted-foreground">
                You are not assigned to teach any class arm or subject yet.
              </p>
              <p className="text-sm text-muted-foreground">
                Ask an admin to assign you under{' '}
                <a
                  href="/dashboard/setup/subjects"
                  className="text-primary hover:underline"
                >
                  Setup → Subjects
                </a>
                .
              </p>
            </div>
          ) : (
            <>
              <h2 className="mb-4 text-[13px] font-semibold uppercase tracking-wider text-muted">
                My class arms
              </h2>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {arms.map((arm) => (
                  <Card key={arm.id} className="border-[1px] hover:border-ink/20">
                    <CardHeader
                      title={arm.label}
                      subtitle={
                        arm.role === 'class teacher'
                          ? 'Class teacher'
                          : 'Subject teacher'
                      }
                    />
                    <div className="px-4 py-3">
                      <p className="text-[12px] font-medium text-ink mb-2">
                        Subjects you teach:
                      </p>
                      {arm.subjects.length === 0 ? (
                        <p className="text-[11px] text-muted-foreground italic">
                          None assigned yet
                        </p>
                      ) : (
                        <ul className="space-y-1 text-[12px]">
                          {arm.subjects.map((subj) => (
                            <li key={subj.id} className="flex items-center gap-2">
                              <Badge tone="ink" className="text-[10px] px-2 py-1">
                                {subj.code ?? '—'}
                              </Badge>
                              <span>{subj.name}</span>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                    <div className="px-4 py-2 border-t">
                      <a
                        href={`/dashboard/setup/exams?armId=${arm.id}`}
                        className="block w-full text-center text-[12px] font-medium text-primary rounded-lg border border-primary/20 hover:bg-primary/5"
                      >
                        View exams & enter marks
                      </a>
                    </div>
                  </Card>
                ))}
              </div>
            </>
          )}
        </div>
      </Card>

      {recentExams.length > 0 ? (
        <Card>
          <CardHeader
            title="Recent exams"
            subtitle="Quick access to mark entry"
          />
          <div className="overflow-x-auto p-4">
            <table className="min-w-full text-sm border-collapse">
              <thead>
                <tr className="border-b text-left text-[12px] font-medium text-muted">
                  <th className="px-3 py-2.5">Exam</th>
                  <th className="px-3 py-2.5">Class arm</th>
                  <th className="px-3 py-2.5">Term</th>
                  <th className="px-3 py-2.5" />
                </tr>
              </thead>
              <tbody>
                {recentExams.map((exam) => (
                  <tr key={exam.id} className="border-b hover:bg-ink/5">
                    <td className="px-3 py-2 font-medium">{exam.name}</td>
                    <td className="px-3 py-2 text-[12px] text-muted">
                      {exam.armLabel}
                    </td>
                    <td className="px-3 py-2 text-[12px] text-muted">
                      {exam.term ?? '—'}
                    </td>
                    <td className="px-3 py-2">
                      <a
                        href={`/dashboard/setup/exams/${exam.id}`}
                        className="text-[12px] font-medium text-primary hover:underline"
                      >
                        Open marks
                      </a>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      ) : null}
    </div>
  )
}
