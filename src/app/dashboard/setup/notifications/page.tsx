import type { Metadata } from 'next'

import { pageTitle } from '@/brand'
import { Badge, Card, CardHeader } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Field, Input } from '@/components/ui/field'
import { requireAdminTenant } from '@/lib/tenant'

import { ActionForm } from '../action-form'
import {
  saveChannelConfigAction,
  toggleChannelAction,
} from './actions'

export const metadata: Metadata = {
  title: pageTitle('Notifications'),
}

export const dynamic = 'force-dynamic'

const CHANNELS: Array<{
  key: string
  label: string
  hint: string
  envVars: string[]
}> = [
  {
    key: 'resend',
    label: 'Email (Resend)',
    hint: 'Transactional email for absence alerts, fee reminders and result notices.',
    envVars: ['RESEND_API_KEY', 'RESEND_FROM_EMAIL', 'RESEND_FROM_NAME'],
  },
  {
    key: 'whatsapp',
    label: 'WhatsApp (Meta Cloud API)',
    hint: 'Template-based WhatsApp messages. Templates need Meta approval before sending.',
    envVars: ['WHATSAPP_TOKEN', 'WHATSAPP_PHONE_NUMBER_ID', 'WHATSAPP_VERIFY_TOKEN'],
  },
]

export default async function NotificationsPage() {
  const { tenant } = await requireAdminTenant()

  return (
    <Card>
      <CardHeader
        title="Notification channels"
        subtitle="Email and WhatsApp alerts for parents and staff."
      />
      <div className="p-5 space-y-6">
        <p className="text-sm text-muted-foreground">
          Configure the channels the school uses for automated alerts. Channels
          are inactive until you enter real keys and switch them on.
        </p>

        {CHANNELS.map((channel) => (
          <Card key={channel.key}>
            <CardHeader
              title={channel.label}
              subtitle={channel.hint}
              action={
                <Badge tone="soon" className="text-[10px] px-2 py-1">
                  Inactive
                </Badge>
              }
            />
            <div className="p-4 space-y-4">
              <p className="text-[12px] text-muted">
                Required env vars: {channel.envVars.join(', ')}
              </p>

              <ActionForm
                action={toggleChannelAction}
                submitLabel="Save"
                pendingLabel="Saving"
                labels={{ provider: 'Channel', isActive: 'Active' }}
              >
                <input type="hidden" name="provider" value={channel.key} />
                <input type="hidden" name="isActive" value="true" />
                <div className="flex items-center gap-2">
                  <Button type="submit" size="sm">
                    Enable channel
                  </Button>
                  <span className="text-[12px] text-muted">
                    Starts inactive until configured.
                  </span>
                </div>
              </ActionForm>

              <ActionForm
                action={saveChannelConfigAction}
                submitLabel="Save config"
                pendingLabel="Saving"
                labels={{ provider: 'Channel', config: 'Config (JSON)' }}
              >
                <Field
                  label="Config (JSON)"
                  htmlFor={`config-${channel.key}`}
                  hint='e.g. {"from_email": "noreply@school.edu.ng", "from_name": "Greenfield College"}'
                >
                  <Input
                    id={`config-${channel.key}`}
                    name="config"
                    placeholder='{"from_email": "..."}'
                  />
                  <input type="hidden" name="provider" value={channel.key} />
                </Field>
              </ActionForm>
            </div>
          </Card>
        ))}

        <div className="bg-ink/[0.04] rounded-xl p-4">
          <h3 className="text-[12px] font-medium text-ink mb-2">
            WhatsApp templates
          </h3>
          <p className="text-sm text-muted">
            WhatsApp messages use Meta-approved templates only. Templates are
            submitted per school and start in 'pending' status until Meta
            approves them. Until then, alerts fall back to email.
          </p>
        </div>
      </div>
    </Card>
  )
}
