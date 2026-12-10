import type { Metadata } from 'next'

import { pageTitle } from '@/brand'
import { Badge, Card, CardHeader } from '@/components/ui/card'
import { Field, Input } from '@/components/ui/field'
import { requireParentTenant } from '@/lib/tenant'
import { listParentStudents } from '@/app/parent/checkout/actions'

export const dynamic = 'force-dynamic'

export const metadata: Metadata = {
  title: pageTitle('My Students'),
}

export default async function StudentsPage() {
  const { tenant } = await requireParentTenant()
  const students = await listParentStudents()

  return (
    <Card>
      <CardHeader title="My Students" subtitle={tenant.name} />
      <div className="p-5">
        <p className="text-sm text-muted-foreground mb-4">
          The students linked to your account for {tenant.name}
        </p>

        {students.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            No students found. Ask the school administrator to enroll students
            or associate them with your account.
          </p>
        ) : (
          <div className="space-y-4">
            {students.map((student) => (
              <div
                key={student.id}
                className="p-4 rounded-md bg-surface border border-border"
              >
                <div className="font-medium">{student.name}</div>
                <div className="text-xs text-muted-foreground">
                  {student.email}
                </div>

                <div className="mt-3 flex flex-wrap gap-4">
                  <a href="/parent/fees" className="text-primary hover underline">
                    Balance and receipts
                  </a>
                  <a
                    href={`/parent/checkout?studentId=${student.id}`}
                    className="text-primary hover underline"
                  >
                    Pay online
                  </a>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </Card>
  )
}