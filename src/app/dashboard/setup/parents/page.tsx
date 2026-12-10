import type { Metadata } from 'next'

import { pageTitle } from '@/brand'
import { Badge, Card, CardHeader } from '@/components/ui/card'
import { Field, Input } from '@/components/ui/field'
import { requireAdminTenant } from '@/lib/tenant'

import { ActionForm } from '../action-form'
import {
  addParentAction,
  linkParentToStudentAction,
  listParentLinks,
  listParents,
  listStudentsForParents,
} from './actions'

export const metadata: Metadata = {
  title: pageTitle('Parents'),
}

export default async function ParentsPage() {
  const { tenant } = await requireAdminTenant()
  const [parents, students, links] = await Promise.all([
    listParents(tenant),
    listStudentsForParents(tenant),
    listParentLinks(tenant),
  ])

  const childrenByParent = new Map<string, typeof links>()
  for (const link of links) {
    const current = childrenByParent.get(link.parentId) ?? []
    current.push(link)
    childrenByParent.set(link.parentId, current)
  }

  return (
    <Card>
      <CardHeader title="Parents" subtitle={tenant.name} />
      <div className="p-5">
        <p className="text-sm text-muted-foreground mb-4">
          Administer parents/guardians for {tenant.name}
        </p>

        <ActionForm
          action={addParentAction}
          submitLabel="Add Parent"
          pendingLabel="Adding parent"
          successText="Parent added."
        >
          <section>
            <Field label="Parent/Guardian name" htmlFor="parentName">
              <Input
                id="parentName"
                name="name"
                placeholder="e.g. Mr. Adebayo"
                required
              />
            </Field>
          </section>

          <section>
            <Field label="Email" htmlFor="parentEmail">
              <Input
                id="parentEmail"
                name="email"
                type="email"
                placeholder="e.g. parent@greenschool.edu.ng"
                required
              />
            </Field>
          </section>

          <section>
            <Field label="Phone" htmlFor="parentPhone">
              <Input
                id="parentPhone"
                name="phone"
                placeholder="+2348031234567 or 08031234567"
                type="tel"
                required
              />
            </Field>
          </section>
        </ActionForm>

        <div className="mt-6 border-t pt-6">
          <h3 className="mb-3 font-medium">Link a parent to a student</h3>
          <ActionForm
            action={linkParentToStudentAction}
            submitLabel="Link parent"
            pendingLabel="Linking"
            successText="Parent linked."
            labels={{ parentId: 'Parent', studentId: 'Student', relationship: 'Relationship' }}
          >
            <div className="grid gap-4 sm:grid-cols-3">
              <Field label="Parent" htmlFor="linkParent">
                <select
                  id="linkParent"
                  name="parentId"
                  required
                  className="h-10 w-full rounded-xl border border-line bg-surface px-3 text-sm"
                >
                  <option value="">Select a parent</option>
                  {parents.map((parent) => (
                    <option key={parent.id} value={parent.id}>
                      {parent.name}
                    </option>
                  ))}
                </select>
              </Field>

              <Field label="Student" htmlFor="linkStudent">
                <select
                  id="linkStudent"
                  name="studentId"
                  required
                  className="h-10 w-full rounded-xl border border-line bg-surface px-3 text-sm"
                >
                  <option value="">Select a student</option>
                  {students.map((student) => (
                    <option key={student.id} value={student.id}>
                      {student.name}
                    </option>
                  ))}
                </select>
              </Field>

              <Field label="Relationship" htmlFor="linkRelationship">
                <Input
                  id="linkRelationship"
                  name="relationship"
                  placeholder="mother, father, guardian"
                  defaultValue="guardian"
                />
              </Field>
            </div>
          </ActionForm>
        </div>

        {/* Parent list */}
        <div className="mt-6 pt-6 border-t">
          {parents.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              No parents added yet. Add your first parent using the form above.
            </p>
          ) : (
            <div className="space-y-3">
              {parents.map((parent) => {
                const children = childrenByParent.get(parent.id) ?? []
                return (
                  <div key={parent.id} className="p-3 rounded-md bg-surface">
                    <div className="font-medium">{parent.name}</div>
                    <div className="text-xs text-muted-foreground">
                      {parent.email}
                      {parent.phone ? ` · ${parent.phone}` : ''}
                    </div>
                    <div className="mt-2 text-xs text-muted-foreground">
                      {children.length === 0
                        ? 'No student linked yet.'
                        : `Linked to: ${children.map((child) => child.studentName).join(', ')}`}
                    </div>
                  </div>
                )
              })}
            </div>
          )}
        </div>
      </div>
    </Card>
  )
}