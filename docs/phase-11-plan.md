# Phase 11 — Alerts: email + WhatsApp (1.5 weeks)

Companion to `IMPLEMENTATION_PLAN.md` §Phase 11 and `docs/product-plan.md`.

## Status
**Not started.** Depends on Phase 10 (Notifier interface + job runner), which is now complete:
- `Notifier` interface + `DbNotifier` + `FakeNotifier` in `src/lib/notifier.ts`
- `jobs`, `job_runs`, `notification_templates`, `notification_deliveries` tables + migration `0016`
- Four job handlers (absence_digest, fee_reminder, weekly_bursar_summary, results_published)
- Cron API, manual-run API, dead-letter API, jobs admin UI

Phase 11 builds the real channels (Resend email + WhatsApp Cloud API), per-guardian channel preferences, metering, and the WhatsApp delivery-status webhook.

---

## Goal

Parents get absence alerts, fee reminders and result notices on **WhatsApp** (where they actually look), with email fallback and per-guardian channel preference. A failed WhatsApp send falls back to email, then in-app notice.

---

## Build

### 1. Schema — one migration (5 new tables)

**`notification_channels`** — per-school channel configuration.
- `id`, `school_id` (FK → schools), `provider` ('resend' | 'whatsapp'), `is_active`
- `config` jsonb: Resend (`api_key`, `from_email`, `from_name`); WhatsApp (`phone_number_id`, `token`, `verify_token`)
- `created_at`, `updated_at`

**`whatsapp_templates`** — WhatsApp Cloud API template submission & approval workflow.
- `id`, `school_id` (FK → schools), `name`, `language`, `category` (authentication/marketing/utility)
- `status` ('pending' | 'approved' | 'rejected' | 'failed'), `meta_template_id` (Meta's id once approved)
- `components` jsonb (header/body/button params with `{{}}` placeholders)
- `created_at`, `updated_at`

**`guardian_preferences`** — per-guardian channel choice + WhatsApp opt-in.
- `id`, `school_id` (FK → schools), `guardian_id` (FK → users.id), unique on (school, guardian)
- `channel` ('email' | 'whatsapp' | 'both' | 'off', default 'email')
- `whatsapp_opt_in` boolean (default false), `whatsapp_opt_in_at` timestamp
- `phone` (E.164, e.g. +2348031234567) — needed for WhatsApp
- `created_at`, `updated_at`

**`message_credits`** — per-school monthly usage meter (for billing credits later).
- `id`, `school_id` (FK → schools), `month` ('YYYY-MM'), `channel` ('email' | 'whatsapp')
- `sent_count` integer (default 0), `reset_at` timestamp
- unique on (school_id, month, channel)

**`delivery_attempts`** — retry log with provider errors.
- `id`, `delivery_id` (FK → notification_deliveries.id), `channel`, `provider`
- `status` ('sent' | 'failed'), `provider_message_id`, `error` text, `attempted_at`

### 2. Providers — two `Notifier` implementations

**`ResendProvider`** (`src/lib/notifications/resend.ts`)
- Sends email via Resend API (`RESEND_API_KEY`, `RESEND_FROM_EMAIL`, `RESEND_FROM_NAME`)
- Implements `Notifier.send(args)`: creates a `notification_deliveries` row (pending → sent/failed), records a `delivery_attempt`, increments `message_credits` for the school/month/channel

**`WhatsAppProvider`** (`src/lib/notifications/whatsapp.ts`)
- Sends WhatsApp via Meta Cloud API (`WHATSAPP_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID`)
- Template-based only (no free-form outside 24-hour window). Resolves the guardian's phone from `guardian_preferences.phone`
- Implements `Notifier.send(args)`: same delivery/attempt/credit tracking as Resend

A **`CompositeNotifier`** (or thin wrapper in `notifier.ts`) chooses the channel per recipient:
1. Read `guardian_preferences` for the recipient
2. If preference includes WhatsApp + opt-in + phone → try WhatsApp first
3. If WhatsApp fails → fall back to email
4. If email fails → leave `notification_deliveries.status = 'failed'` with `error` (in-app notice is the row itself, visible in job history)
5. Respect `DbNotifier` quiet hours + daily send cap on top (no send inside quiet window / over cap)

### 3. Wire job handlers to channel preferences

The four Phase 10 job handlers currently hardcode `channel: 'email'` and notify all guardians. Update them to:
- Look up each guardian's `guardian_preferences`
- Send via the channel(s) they opted into (exactly one message per guardian per run — dedup already added in Phase 10)
- Apply the WhatsApp → email → in-app fallback

### 4. WhatsApp delivery-status webhook

**`POST /api/webhooks/whatsapp`**
- Verifies Meta signature, stores delivery status updates in `delivery_attempts` / flips `notification_deliveries.status` to sent/failed
- Required for the done test ("a failed send retries and is logged with the provider error")

### 5. Admin broadcast (queued through Phase 10 jobs)

- Server action `broadcastNoticeAction` on the jobs page: admin picks a message + target (a class arm, or all parents)
- Creates a `notification_templates` row (or reuses one) and queues a `job_runs` entry via the Phase 10 scheduler so broadcasts go through the same retry/dedup/cap pipeline

### 6. UI

- **School channel settings** (`/dashboard/setup/notifications`): enable Resend (from email/name) and WhatsApp (phone number id + token), toggle per provider
- **Guardian preferences** (extend the Parents page): per guardian, choose email / WhatsApp / both / off + WhatsApp opt-in checkbox + phone (E.164)
- **Credits usage** (small card): messages sent this month per school, per channel

### 7. Environment variables

Add to `.env.example` (fill in `.env.local`):
```
# Phase 11 — Alerts
RESEND_API_KEY=re_...
RESEND_FROM_EMAIL=noreply@school.edu.ng
RESEND_FROM_NAME=Greenfield College
WHATSAPP_TOKEN=EAAB...
WHATSAPP_PHONE_NUMBER_ID=1234567890
WHATSAPP_VERIFY_TOKEN=...
```

---

## Schema (tables/columns added)

| Table | Purpose |
|---|---|
| `notification_channels` | per-school Resend + WhatsApp config |
| `whatsapp_templates` | Meta template submission & approval state |
| `guardian_preferences` | per-guardian channel + opt-in + phone |
| `message_credits` | per-school per-month sent counts |
| `delivery_attempts` | per-attempt provider log + errors |

Every table gets `school_id` + index (tenancy rule). Migrations are never edited after apply.

---

## Out of scope

- SMS (later, only if a school pays for it)
- Two-way WhatsApp conversations / in-app chat
- Free-form WhatsApp messages outside the 24-hour customer-service window (template-only)
- Marketing messages

---

## Done test

> mark a student absent → the primary guardian gets exactly one WhatsApp and one email; disable WhatsApp for that guardian → email only; a failed send retries and is logged with the provider error.

Test path (with test/fake keys, offline):
1. Seed a school with Resend + WhatsApp channels enabled, one guardian with channel='both' and WhatsApp opted in, one absent student linked to that guardian.
2. Run the `absence_digest` job → assert exactly one WhatsApp delivery AND one email delivery for that guardian (no duplicates), `message_credits` incremented for both channels.
3. Flip the guardian's preference to `email` → re-run → assert exactly one email, zero WhatsApp.
4. Make the WhatsApp provider throw → assert the delivery falls back to email, `delivery_attempts` rows logged with the provider error, `notification_deliveries.status = 'failed'` for WhatsApp.

---

## Demo

"Parent gets a WhatsApp at 8:30 that her son is absent — before she leaves for work." With email as the fallback and the bursar seeing delivery status in the job log.

---

## Sell

Yes — differentiator. **WPSchoolPress has no WhatsApp.** Nigerian parents live on WhatsApp; this is the feature that gets a proprietor to switch.

---

## Risks & mitigation

| Risk | Mitigation |
|---|---|
| WhatsApp templates rejected by Meta | Submit utility templates (absence, fee due, results published) early in the phase; email is the fallback so the product still works |
| No Resend / WhatsApp keys in dev | `FakeNotifier` covers the full test suite offline; real providers only needed for the staging demo |
| Phone numbers not in E.164 | Reuse the Phase 3 phone normalisation (`+234`/`0803`/`803` → E.164) when capturing guardian phone |
| Double-sends across retry + fallback | Dedup per guardian per job run (already in Phase 10 `feeReminder`); `notification_deliveries` is the source of truth |
| Quiet hours / daily cap blocking alerts | Configurable per school; documented so admins know why a message didn't go out at 2am |

---

## Dependency

**Phase 10 before 11** — reminders need the job runner + Notifier interface (done). Phase 11 plugs its providers into Phase 10's `Notifier`.

---

## Phase gate checklist (run at end of phase)

- [ ] Migration written, applied to a fresh DB, `pnpm db:reset` works
- [ ] Seed script covers `notification_channels`, `whatsapp_templates`, `guardian_preferences`, `message_credits`
- [ ] Unit tests pass: channel preference resolution, WhatsApp→email fallback, exactly-one-per-guardian, credits increment
- [ ] Deployed to staging; demo login works on a real phone over mobile data
- [ ] Previous phases' done tests still pass (regression)
- [ ] `docs/decisions.md` updated (provider choice, template approval lead time)
- [ ] Scope for Phase 12 (session rollover) re-read and re-confirmed before starting
