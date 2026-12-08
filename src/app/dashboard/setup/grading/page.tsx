import type { Metadata } from 'next'

import { pageTitle } from '@/brand'
import { Card, CardHeader } from '@/components/ui/card'
import { Field, Input } from '@/components/ui/field'
import { ensureGradingDefaults, getGradingScheme } from '@/lib/academics'
import { requireAdminTenant } from '@/lib/tenant'

import { ActionForm } from '../action-form'
import { saveGradingAction } from '../actions'

export const metadata: Metadata = {
  title: pageTitle('Grading'),
}

const MAX_COMPONENTS = 6
const MAX_BANDS = 12

export default async function GradingPage() {
  const { tenant } = await requireAdminTenant()

  // A school that has never opened this page gets the Nigerian defaults, so the
  // form is never blank and marks can be computed from day one.
  await ensureGradingDefaults(tenant)
  const scheme = await getGradingScheme(tenant)

  const componentRows = Array.from({ length: MAX_COMPONENTS }, (_, index) => ({
    index,
    component: scheme.components[index],
  }))
  const bandRows = Array.from({ length: MAX_BANDS }, (_, index) => ({
    index,
    band: scheme.bands[index],
  }))

  return (
    <Card>
      <CardHeader
        title="Grading scheme"
        subtitle="How term scores are built and how they become grades. Saved as a set."
      />

      <div className="p-5">
        <ActionForm
          action={saveGradingAction}
          submitLabel="Save grading scheme"
          pendingLabel="Saving"
          labels={{ components: 'Exam components', bands: 'Grade bands', passMark: 'Pass mark' }}
          successText="Grading scheme saved."
          resetOnSuccess={false}
          className="space-y-7"
        >
          <section>
            <h3 className="text-[13px] font-medium text-ink">Assessment components</h3>
            <p className="mt-1 text-[12px] leading-relaxed text-muted">
              The parts of a term score. Weights must add up to 100 — the default is CA1 20,
              CA2 20, Exam 60. Leave a row blank to use fewer components.
            </p>

            <div className="mt-3 space-y-2">
              {componentRows.map(({ index, component }) => (
                <div key={index} className="grid grid-cols-[1fr_88px] gap-2">
                  <Field label={`Component ${index + 1}`} htmlFor={`component-${index}-name`}>
                    <Input
                      id={`component-${index}-name`}
                      name={`component-${index}-name`}
                      defaultValue={component?.name ?? ''}
                      placeholder={index === 0 ? 'CA1' : ''}
                      className="h-10"
                    />
                  </Field>
                  <Field label="Weight" htmlFor={`component-${index}-weight`}>
                    <Input
                      id={`component-${index}-weight`}
                      name={`component-${index}-weight`}
                      type="number"
                      min={1}
                      max={100}
                      defaultValue={component?.weight ?? ''}
                      className="h-10"
                    />
                  </Field>
                </div>
              ))}
            </div>
          </section>

          <section>
            <h3 className="text-[13px] font-medium text-ink">Grade bands</h3>
            <p className="mt-1 text-[12px] leading-relaxed text-muted">
              Highest first. Ranges must not overlap. A1–F9 is the WAEC convention most
              Nigerian schools print.
            </p>

            <div className="mt-3 space-y-2">
              {bandRows.map(({ index, band }) => (
                <div key={index} className="grid grid-cols-4 gap-2 sm:grid-cols-[72px_84px_84px_1fr]">
                  <Field label="Grade" htmlFor={`band-${index}-label`}>
                    <Input
                      id={`band-${index}-label`}
                      name={`band-${index}-label`}
                      defaultValue={band?.label ?? ''}
                      placeholder={index === 0 ? 'A1' : ''}
                      className="h-10"
                    />
                  </Field>
                  <Field label="From" htmlFor={`band-${index}-min`}>
                    <Input
                      id={`band-${index}-min`}
                      name={`band-${index}-min`}
                      type="number"
                      min={0}
                      max={100}
                      defaultValue={band?.minScore ?? ''}
                      className="h-10"
                    />
                  </Field>
                  <Field label="To" htmlFor={`band-${index}-max`}>
                    <Input
                      id={`band-${index}-max`}
                      name={`band-${index}-max`}
                      type="number"
                      min={0}
                      max={100}
                      defaultValue={band?.maxScore ?? ''}
                      className="h-10"
                    />
                  </Field>
                  <Field label="Remark" htmlFor={`band-${index}-remark`}>
                    <Input
                      id={`band-${index}-remark`}
                      name={`band-${index}-remark`}
                      defaultValue={band?.remark ?? ''}
                      placeholder="Excellent"
                      className="h-10"
                    />
                  </Field>
                </div>
              ))}
            </div>
          </section>

          <section className="max-w-xs">
            <Field
              label="Pass mark"
              htmlFor="passMark"
              hint="Below this a student is marked failed in the subject. Reports and promotions use it."
            >
              <Input
                id="passMark"
                name="passMark"
                type="number"
                min={0}
                max={100}
                defaultValue={scheme.passMark}
                className="h-10 w-28"
              />
            </Field>
          </section>
        </ActionForm>
      </div>
    </Card>
  )
}
