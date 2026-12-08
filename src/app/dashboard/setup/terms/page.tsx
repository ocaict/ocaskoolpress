import type { Metadata } from 'next'

import { pageTitle } from '@/brand'
import { Badge, Card, CardHeader } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Field, Input, Select } from '@/components/ui/field'
import { listTerms, TERM_NUMBERS, type Term } from '@/lib/academics'
import { formatDay } from '@/lib/format'
import { requireAdminTenant } from '@/lib/tenant'

import { ActionForm } from '../action-form'
import { addTermAction, deleteTermAction, setCurrentTermAction } from '../actions'

export const metadata: Metadata = {
  title: pageTitle('Terms'),
}

/** The session a Nigerian school is most likely in today. */
function suggestedSession(now = new Date()): string {
  const year = now.getUTCFullYear()
  const start = now.getUTCMonth() + 1 >= 9 ? year : year - 1
  return `${start}/${start + 1}`
}

export default async function TermsPage() {
  const { tenant } = await requireAdminTenant()
  const terms = await listTerms(tenant)
  const current = terms.find((term) => term.isCurrent)
  const session = suggestedSession()

  const bySession = new Map<string, Term[]>()
  for (const term of terms) {
    const list = bySession.get(term.session) ?? []
    list.push(term)
    bySession.set(term.session, list)
  }

  return (
    <div className="space-y-4">
      <Card className="p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="text-[11px] font-medium uppercase tracking-wider text-muted">
              Current term
            </p>
            {current ? (
              <>
                <p className="mt-1 text-[17px] font-semibold text-ink">
                  {current.session} &middot; Term {current.termNumber}
                </p>
                <p className="mt-0.5 text-[12px] text-muted">
                  {formatDay(current.startsOn)} — {formatDay(current.endsOn)}
                </p>
              </>
            ) : (
              <p className="mt-1 text-[14px] font-medium text-danger">
                No current term yet. Add one below — attendance, marks and fees all hang off
                it.
              </p>
            )}
          </div>
          {current ? <Badge tone="live">In progress</Badge> : null}
        </div>
      </Card>

      <Card>
        <CardHeader
          title="Terms"
          subtitle="Three terms make a session. Only one can be current at a time."
        />

        {terms.length === 0 ? (
          <p className="px-5 py-6 text-[13px] text-muted">
            No terms yet. Add the session your school is in, starting with term 1.
          </p>
        ) : (
          <div className="divide-y divide-line">
            {[...bySession.entries()].map(([label, sessionTerms]) => (
              <div key={label} className="px-5 py-4">
                <p className="text-[11px] font-medium uppercase tracking-wider text-muted">
                  Session {label}
                </p>
                <ul className="mt-2 space-y-1.5">
                  {sessionTerms.map((term) => (
                    <li
                      key={term.id}
                      className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-xl border border-line px-3 py-2.5"
                    >
                      <span className="w-16 text-[13px] font-medium text-ink">
                        Term {term.termNumber}
                      </span>
                      <span className="flex-1 text-[12px] text-muted">
                        {formatDay(term.startsOn)} — {formatDay(term.endsOn)}
                      </span>

                      {term.isCurrent ? (
                        <Badge tone="live">Current</Badge>
                      ) : (
                        <form action={setCurrentTermAction}>
                          <input type="hidden" name="termId" value={term.id} />
                          <Button type="submit" size="sm" variant="secondary">
                            Make current
                          </Button>
                        </form>
                      )}

                      <form action={deleteTermAction}>
                        <input type="hidden" name="termId" value={term.id} />
                        <Button
                          type="submit"
                          size="sm"
                          variant="ghost"
                          className="text-danger/80 hover:bg-danger/5 hover:text-danger"
                        >
                          Remove
                        </Button>
                      </form>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        )}
      </Card>

      <Card>
        <CardHeader title="Add a term" subtitle="Dates are printed on report cards." />
        <div className="p-5">
          <ActionForm
            action={addTermAction}
            submitLabel="Add term"
            pendingLabel="Adding"
            labels={{ session: 'Session', termNumber: 'Term', startsOn: 'Start', endsOn: 'End' }}
            successText="Term added."
          >
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Session" htmlFor="session" hint="For example 2026/2027.">
                <Input
                  id="session"
                  name="session"
                  defaultValue={session}
                  placeholder="2026/2027"
                  inputMode="numeric"
                />
              </Field>

              <Field label="Term" htmlFor="termNumber">
                <Select id="termNumber" name="termNumber" defaultValue="1">
                  {TERM_NUMBERS.map((number) => (
                    <option key={number} value={number}>
                      Term {number}
                    </option>
                  ))}
                </Select>
              </Field>

              <Field label="Starts on" htmlFor="startsOn">
                <Input id="startsOn" name="startsOn" type="date" required />
              </Field>

              <Field label="Ends on" htmlFor="endsOn">
                <Input id="endsOn" name="endsOn" type="date" required />
              </Field>
            </div>

            <label className="flex items-center gap-2 text-[13px] text-ink">
              <input
                type="checkbox"
                name="makeCurrent"
                defaultChecked={!current}
                className="h-4 w-4 rounded border-line text-primary focus:ring-primary/30"
              />
              Make this the current term
            </label>
          </ActionForm>
        </div>
      </Card>
    </div>
  )
}
