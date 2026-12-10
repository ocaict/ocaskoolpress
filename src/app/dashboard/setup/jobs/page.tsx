import type { Metadata } from 'next'

import { pageTitle } from '@/brand'
import { Badge, Card, CardHeader } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Field, Input, Select } from '@/components/ui/field'
import { requireAdminTenant } from '@/lib/tenant'
import { ActionForm } from '../action-form'
import {
  getJobRunHistory,
  listJobs,
  runAllDueJobsAction,
  runJobNowAction,
  toggleJobAction,
  type JobRow,
  type JobRunRow,
} from './actions'

export const metadata: Metadata = {
  title: pageTitle('Jobs'),
}

export const dynamic = 'force-dynamic'

export default async function JobsPage() {
  const { tenant } = await requireAdminTenant()
  const jobsList = await listJobs(tenant)

  return (
    <Card>
      <CardHeader title="Jobs" subtitle={tenant.name} />
      <div className="p-5 space-y-6">
        <p className="text-sm text-muted-foreground">
          Automated jobs run on a schedule per school: absence digests, fee
          reminders, weekly bursar summaries, results-published notices.
        </p>

        <div className="flex items-center gap-3 mb-4">
          <ActionForm
            action={runAllDueJobsAction}
            submitLabel="Run all due jobs"
            pendingLabel="Running"
            successText="Jobs executed."
            labels={{}}
          >
            <Button type="submit">Run all due jobs</Button>
          </ActionForm>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-sm border-collapse">
            <thead>
              <tr className="border-b text-left text-[12px] font-medium text-muted">
                <th className="px-3 py-2.5">Job</th>
                <th className="px-3 py-2.5">Type</th>
                <th className="px-3 py-2.5">Schedule</th>
                <th className="px-3 py-2.5">Status</th>
                <th className="px-3 py-2.5">Last run</th>
                <th className="px-3 py-2.5">Next run</th>
                <th className="px-3 py-2.5" />
              </tr>
            </thead>
            <tbody>
              {jobsList.length === 0 ? (
                <tr>
                  <td className="px-3 py-4 text-center text-muted" colSpan={7}>
                    No jobs configured yet.
                  </td>
                </tr>
              ) : (
                jobsList.map((job) => (
                  <tr key={job.id} className="border-b">
                    <td className="px-3 py-2 font-medium">{job.name}</td>
                    <td className="px-3 py-2 text-[12px] text-muted">
                      {job.type}
                    </td>
                    <td className="px-3 py-2 font-mono text-[12px] text-muted">
                      {job.cron}
                    </td>
                    <td className="px-3 py-2">
                      <Badge
                        tone={job.isActive ? 'live' : 'soon'}
                        className="text-[10px] px-2 py-1"
                      >
                        {job.isActive ? 'Active' : 'Inactive'}
                      </Badge>
                    </td>
                    <td className="px-3 py-2 text-[12px] text-muted">
                      {job.lastRunAt ? new Date(job.lastRunAt).toLocaleString() : '—'}
                    </td>
                    <td className="px-3 py-2 text-[12px] text-muted">
                      {job.nextRunAt ? new Date(job.nextRunAt).toLocaleString() : '—'}
                    </td>
                    <td className="px-3 py-2">
                      <ActionForm
                        action={toggleJobAction}
                        submitLabel={job.isActive ? 'Disable' : 'Enable'}
                        pendingLabel="Toggling"
                        labels={{ jobId: 'Job', isActive: 'Active' }}
                      >
                        <input type="hidden" name="jobId" value={job.id} />
                        <input
                          type="hidden"
                          name="isActive"
                          value={String(!job.isActive)}
                        />
                        <Button type="submit" size="sm">
                          {job.isActive ? 'Disable' : 'Enable'}
                        </Button>
                      </ActionForm>
                      <Button
                        size="sm"
                        onClick={() => {
                          // Navigate to run history
                          const url = new URL(window.location.href)
                          url.searchParams.set('jobId', job.id)
                          window.location.href = url.toString()
                        }}
                      >
                        History
                      </Button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {jobsList.length > 0 && (
          <div className="pt-4 border-t">
            <h3 className="font-medium mb-3">Job run history</h3>
            <div className="overflow-x-auto">
              <table className="w-full text-sm border-collapse">
                <thead>
                  <tr className="border-b text-left text-[12px] font-medium text-muted">
                    <th className="px-3 py-2.5">Job</th>
                    <th className="px-3 py-2.5">Status</th>
                    <th className="px-3 py-2.5">Attempts</th>
                    <th className="px-3 py-2.5">Started</th>
                    <th className="px-3 py-2.5">Completed</th>
                    <th className="px-3 py-2.5">Error</th>
                  </tr>
                </thead>
                <tbody>
                  {/* Job run history would be loaded per-job on demand */}
                  <tr>
                    <td className="px-3 py-2 text-center text-muted" colSpan={6}>
                      Select a job above to view its run history.
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    </Card>
  )
}
