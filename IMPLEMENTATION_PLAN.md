# Phase-by-phase implementation plan

Companion to `docs/product-plan.md` (§12 has the locked architecture decisions, §13 the
brand: **OCASKoolPress**).
Market: **Nigeria, NGN, Paystack.** Tenancy: **multi-tenant SaaS only.** No per-school
installs, no Electron, no Capacitor in v1.

Status: Phases 0–7 implemented and verified (tsc --noEmit clean, vitest 40/40 passing).
Phase 8 Paystack intentionally untouched.

---

## 0. How this plan is structured

**One phase = one thing a school can see working.** A phase never contains two
half-finished features. If a feature can break data or block a term, it gets its own
phase and its own test — that applies to Paystack (Phase 8), session rollover (Phase 12),
offline sync (Phase 14) and CBT (Phase 17).

Each phase card has the same seven parts:

```
Goal          one sentence, the user-visible outcome
Build         what gets written
Schema        tables/columns added (migrations, one per phase)
Out of scope  what you are NOT allowed to touch this phase
Done test     the click-through that must pass before the next phase starts
Demo          the 3-minute story you show a proprietor
Sell          what this phase adds to the sales pitch (or "none")
```

**Phase gate checklist — run at the end of every phase, no exceptions:**

- [ ] Migration written, applied to a fresh DB, and `pnpm db:reset` works
- [ ] Seed script covers the new tables
- [ ] Unit tests pass for any arithmetic (marks, positions, balances)
- [ ] Deployed to staging; demo login works on a real phone over mobile data
- [ ] Previous phases' done tests still pass (regression, manually if needed)
- [ ] `docs/decisions.md` updated with anything surprising
- [ ] Scope for the next phase re-read and re-confirmed before starting

**Rules that make phasing work:** integrations behind interfaces with fake local
implementations (`PaymentProvider`, `Notifier`, `Storage`, `PdfRenderer`); feature flags
per school; no editing applied migrations; never start a phase with the previous phase's
bugs open.

---

## 1. Milestones overview

| Milestone | Phases | Weeks | What it means |
|---|---|---|---|
| **A. Records** | 0–4 | 5 | A school's students, staff and daily attendance live in the app. First paid pilots possible. |
| **B. A whole term** | 5–7 | 5 | Marks, report cards and fees. The product a school actually renews. **Primary v1.** |
| **C. Money online** | 8–10 | 3 | Paystack, DVA reconciliation, automation. |
| **D. Communication** | 11–13 | 3.5 | WhatsApp/email alerts, safe rollover, timetable. |
| **E. Teaching** | 14–17 | 6 | Offline, messaging, assignments, lessons, CBT. |
| **F. Trust & scale** | 18–21 | 3+ | Analytics, documents, expenses, then on-demand modules. |

**v1 = Phases 0–9 = 13 weeks** of building at a steady pace with AI assistance, ~15–17
with normal overruns plus the CAC/Paystack onboarding wait. Everything from Phase 10 on is
post-revenue.

Ordering principle: **sell before you're finished.** You can demo Phases 0–4 to a
proprietor in week 5 and take a deposit; do not wait for Phase 9.

---

## Phase 0 — Foundation & tenancy (1 week)

**Goal:** a school can sign up, log in, and see its own empty dashboard with its own
name, logo and colours.

**Build**
- Next.js 15 (App Router) + TypeScript + Tailwind + shadcn/ui; Drizzle + Postgres (Neon).
- `schools`, `users`, `sessions`; Better Auth with email/password + magic link.
- Tenant resolution in one middleware: host or `/s/:slug` → `schools` row →
  `schoolId` in request context. One repository layer that injects `schoolId`; routes
  may never read `school_id` from the body.
- Roles: Admin, Teacher, Student, Parent, Bursar (Bursar unused until Phase 7).
- App shell: sidebar per role, mobile bottom nav, empty states, toasts, dark-mode-safe
  brand colours, ₦ formatting helper, Africa/Lagos timezone handling.
- School signup wizard (name, slug, logo upload to R2, colours), plus platform
  super-admin (hidden route) to list/impersonate schools for support.
- Deploy to Cloudflare Workers with Static Assets; nightly `pg_dump` → R2.

**Schema:** `schools`, `users`, `sessions`, `audit_logs` (empty-table + write helper).

**Out of scope:** classes, students, anything academic. No email templates beyond
verification.

**Done test:** create a school from a phone, upload a logo, log in as admin, log out, log
in again; a second school sees none of the first school's data (verify by direct API call,
not just the UI).

**Demo:** "This is your school's own portal — your name, your colours, your logo, on any
phone." (Weak alone. It is the stage, not the play.)

**Sell:** nothing. Do not show schools an empty app.

---

## Phase 1 — School setup: sessions, classes, subjects, grading (1 week)

**Goal:** an admin configures a Nigerian secondary school in under 15 minutes without help.

**Build**
- Sessions and terms: 3 terms/year, custom dates, one `is_current` term. **Everything
  later is term-scoped** — this is the single most important schema decision.
- Classes (JSS1–SS3) and arms (A, B, Science, Arts) with capacity; class teacher.
- Subjects with codes; subject-teacher assignment per class+arm.
- Grading scheme per school: named components with weights (default CA1 20 / CA2 20 /
  Exam 60), grade bands (A1–F9 or A–F), pass mark, position rules.
- Settings: address, phone, principal name/signature image, motto, term dates shown on
  report cards.

**Schema:** `academic_terms`, `classes`, `class_arms`, `subjects`, `class_subjects`,
`grading_bands`, `exam_components` (template only), `schools.settings` jsonb.
Every new table gets `school_id` + index.

**Out of scope:** timetables, student records, importing anything.

**Done test:** from a fresh login, build JSS1–SS3 with two arms, 12 subjects, assign two
teachers, set CA1/CA2/Exam weights, and see the terms list correctly mark Term 1 current.

**Demo:** "Your whole school structure, typed once. No more Excel files per class."

**Sell:** enables everything after it; not a standalone pitch.

---

## Phase 2 — Staff accounts & permissions (0.5 week)

**Goal:** teachers can log in and only see their own classes and subjects.

**Build**
- Create/edit staff, email invite with a set-password link, deactivate (never hard-delete).
- Permission matrix enforced **server-side** on every route: Admin (all), Teacher (own
  class arms + own subjects), Bursar (fees only), Parent/Student (own children/self).
- Teacher dashboard: my classes, my subjects, quick links (disabled with "coming soon"
  flags, not broken buttons).
- Password reset; forced change on first login; login attempt throttling.

**Schema:** `users.role`, `users.status`, `users.is_active`, `teacher_class_arms`,
audit log writes on create/deactivate.

**Out of scope:** attendance, grade entry (teachers see empty screens).

**Done test:** a teacher logging in directly hits a 403 on another class's URL; a
deactivated teacher's session dies immediately.

**Demo:** "Every teacher has their own login. Nobody edits what isn't theirs."

**Sell:** none.

---

## Phase 3 — Students, guardians & CSV import (1.5 weeks)

**Goal:** a school's full student body, with parents attached, exists in the app in one
afternoon — including the 400-row Excel file they already have.

**Build**
- Student profile: admission number (unique per school), name, DOB, gender, class/arm,
  photo, status (active/graduated/withdrawn), admission date, medical notes.
- Guardians: name, phone, email, relationship, occupation, primary flag; a guardian can
  have several children; a child can have two guardians. Auto-create parent logins
  (or invite).
- **CSV/Excel import wizard:** upload → detect headers → map columns → validate → preview
  first 10 rows with per-row errors → commit. Handles: duplicate admission numbers, bad
  dates, missing class, phones in `+234`/`0803`/`803` forms (normalise to E.164), and a
  downloadable error file. Idempotent re-import by admission number.
- Student/staff list with search, filter by class/arm/status, pagination.
- Bulk actions: assign class, generate parent invites, print class list.
- **Data protection in this phase, not later:** per-school DPA acceptance at signup,
  parent consent record, and a full export of a school's student data (CSV) — required
  before you ever hold a real school's children's data.

**Schema:** `students`, `guardians`, `student_guardians`, `import_jobs`, `import_errors`,
`consents`.

**Out of scope:** attendance, results, fees. No photo editing (crop/rotate) beyond upload.

**Done test:** import the included 200-row messy sample (mixed date formats, 6 duplicates,
3 phone formats) and get exactly 200 students, zero duplicate admission numbers, all
phones E.164; re-import the same file and nothing duplicates.

**Demo:** "This is your Excel file. Watch it become a searchable register with parent
phone numbers in 2 minutes."

**Sell:** first real value — this is a pitch on its own ("digital student records"), and
it is the moment a school feels the switching cost.

---

## Phase 4 — Attendance (1 week)

**Goal:** a class teacher marks a register in under 30 seconds on a phone, and the school
can see any day's register for any class.

**Build**
- Daily register per class arm: default all present, tap to mark absent/late, reason
  per absent student, one save. Works on a cheap Android in a bad network (single request,
  optimistic UI, retry).
- Lock a day after submission unless an admin reopens (with audit entry).
- Views: today, by date, per student history, per-class percentage for the term.
- Admin/staff attendance: simple present/absent, no leave workflow yet.
- Absence alert is **not** here — it lands with Phase 11's notifier (keeps this phase small).

**Schema:** `attendance` (unique on `school_id, student_id, date`), `attendance_reasons`,
`staff_attendance`.

**Out of scope:** QR/biometric, WhatsApp, timetabled period attendance, offline.

**Done test:** mark a 40-student class with 5 absentees in <30s on a mid-range Android on
3G; the same student cannot get two records for one date; the percentage matches a hand
count for a week of data.

**Demo:** "Your morning register, done by 8:05, and the head teacher sees every class
without collecting a single notebook."

**Sell:** yes — this alone replaces a daily paper process. Good pilot-sale phase.

---

## Phase 5 — Exams & mark entry (1.5 weeks)

**Goal:** a teacher enters marks for their subject without a spreadsheet, and the school
can see who is missing marks before results are due.

**Build**
- Exams per term (name, dates, which classes); components per exam from the Phase 1
  grading scheme (CA1, CA2, Exam).
- Mark entry grid: class × subject × component, keyboard-first (Tab/Enter), bulk fill,
  save per row with optimistic UI, hard validation (0–max, no alpha), "no exam" flag for
  exempt students.
- Progress board for admins: which subjects/classes are entered, which are outstanding.
- Score caps per component enforced from the scheme; audit trail of every edit
  (who, what, when) — parents will challenge results.
- CSV export of raw marks.

**Schema:** `exams`, `exam_subjects`, `results` (unique on `exam_subject_id, student_id,
component_id`), `mark_change_log`.

**Out of scope:** computing totals/positions (Phase 6), report card PDFs, CBT.

**Done test:** enter 3 components for 45 students × 6 subjects with the keyboard only;
reload mid-way and lose nothing; try a score of 21/20 and get a clear rejection; edit a
mark and see the change in the audit log.

**Demo:** "Marks go in once, on any phone, and nobody's file gets lost or overwritten."

**Sell:** yes, to the exams officer — but do not sell this without Phase 6; raw marks are
not a product.

---

## Phase 6 — Results computation & report cards (1.5 weeks)

**Goal:** a printable, branded report card per student, with totals, average, grade,
position and remarks, generated in one click for a whole class.

**Build**
- Compute engine: weighted totals, subject grade from band, subject position, class
  average, student total/average, overall position **with tie handling** (1, 1, 3 — decide
  and document it), auto remarks from templates.
- Teacher comment per student (optional) and principal comment (bulk-apply default).
- Report card: school header/logo/motto, student photo, attendance summary for the term,
  subject table, affective/psychomotor optional, grading key, signatures, QR code linking
  to a verification URL.
- PDF via `PdfRenderer` interface (react-pdf) — one page per student, batch to a ZIP for a
  class, print-friendly A4.
- Publish/unpublish control: parents see nothing until the school publishes the term.
- Broadsheet per class (all students × all subjects, positions) as an XLSX export.
- **Unit tests on the arithmetic are mandatory here** — positions, ties, weighted totals,
  missing-mark handling.

**Schema:** `report_cards`, `student_term_summary`, `verification_tokens`.

**Out of scope:** cumulative history across terms, transcript, analytics charts.

**Done test:** for a seeded class of 45 with deliberate ties and 2 missing marks, totals
and positions match a hand-calculated sheet exactly; a parent cannot see results before
publish; PDF prints correctly on A4 from Chrome and from a phone.

**Demo:** "Term ends Friday. Click once, get 400 report cards with positions and your
signature, and parents get a QR-verified copy."

**Sell:** **this is the headline sale.** Attendance + report cards is the v1 pitch.

---

## Phase 7 — Fees: structure, invoices, cash payments (2 weeks)

**Goal:** every student has a correct balance for the term, and the bursar can take cash
or a bank transfer and hand over a receipt in 20 seconds.

**Build**
- Fee heads (tuition, bus, books, uniform) and fee structures per class/term, with
  optional installment split and due dates.
- Bulk invoice generation per class/term; discounts/scholarships and sibling discounts;
  adjustments with reason codes and audit trail.
- Payment recording: cash, bank transfer, POS, cheque — amount, date, reference, payer,
  received by. Part payments, overpayment credit to next term, one receipt PDF per
  payment with a receipt number.
- Balances: per student, per class, per term; defaulters list; daily collections summary;
  "collected today / this term" on the bursar dashboard.
- Manual bank-transfer matching: the bursar types a reference and gets suggested students.
- Parent view: what is owed, what has been paid, receipts.

**Schema:** `fee_heads`, `fee_structures`, `fee_structure_items`, `invoices`,
`invoice_items`, `payments`, `payment_allocations`, `discounts`, `receipts`.

**Out of scope:** Paystack (Phase 8), reminders (Phase 12), expenses/payroll.

**Done test:** generate invoices for 3 classes; record a part payment, a full payment and
an overpayment; balances reconcile to the naira against a hand sheet; the receipt PDF has
a unique sequential number per school; a second school's receipt numbering is independent.

**Demo:** "Your fee book, live. Every parent's balance correct, every receipt printed,
and you can see what came in today."

**Sell:** yes — fees are why bursars sign the cheque. **End of Phase 7 = end of Milestone
B = the product you charge for.**

---

## Phase 8 — Paystack: online fee payment (1.5 weeks) — *own phase on purpose*

Money-moving code gets its own phase, its own tests and a quiet week to stabilise. A
double-posted payment or a lost webhook costs you a school.

**Goal:** a parent pays from their phone and the balance updates itself, with the money
landing in the **school's** bank account.

**Build**
- `PaymentProvider` interface with a fake provider for dev/test (no keys, no network).
- Onboarding per school: collect settlement bank details → create a **Paystack
  subaccount** → store `paystack_subaccount_code` on the school. Your platform charge via
  `percentage_charge` / `transaction_charge` (default 0 for v1 — subscription is billed
  separately to the school).
- Parent checkout: choose invoice or amount, minimum/installment rules, redirect to
  Paystack, return page that **verifies server-side** before showing success.
- Webhook `POST /api/webhooks/paystack`: verify signature, idempotent on `reference`,
  handle `charge.success`, `transfer.success`, `refund.*`, disputes; store raw payload.
- Reconciliation: any webhook payment with no matching invoice goes to an "unmatched
  payments" queue for the bursar to allocate.
- Payment states: pending → success / failed / expired / reversed; a bursar-visible list
  with the ability to retry or mark as manually settled.
- Integer kobo everywhere; no floats in the money path; currency fixed to NGN.
- Nightly reconciliation job: compare local successful payments vs Paystack
  `transaction/verify` for the last 48h; alert on mismatch.
- **Subscription billing** for your own product: Paystack Invoices/Payment Page per school,
  separate from parent payments, with plan + expiry shown to the admin.

**Schema:** `schools.paystack_subaccount_code`, `payments.provider`, `payments.provider_ref`,
`payments.provider_payload`, `webhook_events`, `unmatched_payments`, `subscriptions`.

**Out of scope:** card saving/authorisation reuse, DVA (Phase 9 or 12), other gateways,
refunds initiated by parents.

**Done test:** with test keys — full payment, part payment, abandoned payment expires,
duplicate webhook posts one payment, a webhook for another school's reference cannot
credit your school, a tampered return URL cannot fake success, and `pnpm test` runs the
whole payment suite with the fake provider offline.

**Demo:** "Parent pays at 11pm from her phone. By 11:01 the bursar's balance is right and
the receipt exists. The money went to *your* account, not mine."

**Sell:** big one — "we collect fees for you".

**Dependency:** Paystack live keys need CAC + BVN + settlement account. Start the
registration in week 1 of Phase 0; test mode covers the entire build.

---

## Phase 9 — Fee DVA auto-reconciliation (1 week)

**Goal:** each student has a dedicated account number, so a parent's ordinary bank
transfer matches the right student with zero human work.

**Build**
- Request Paystack Dedicated Virtual Account per student (on demand, not all at once);
  store account number/bank on the student.
- Match incoming transfers by account number → auto-allocate to that student's oldest
  open invoice; unmatched/unexpected amounts go to an exceptions queue.
- Show the account number on the parent invoice page, the printed invoice and the receipt.
- Bursar view of transfers received today with match status.

**Schema:** `student_virtual_accounts`, `bank_transfers`, `payment_allocations`.

**Out of scope:** virtual accounts for staff, cards, USSD-specific work.

**Done test:** a ₦5,000 transfer to a student's DVA auto-allocates to the oldest invoice
and generates a receipt; a transfer to an unknown account lands in exceptions and changes
no balance.

**Demo:** "Parents already transfer to your GTB account. Now it reconciles itself."

**Sell:** yes — the bursar's worst daily job, gone.

---

## Phase 10 — Automation & scheduled jobs (0.5 week)

**Goal:** the repetitive messages send themselves, once, at the right time.

**Build**
- Job runner (Cloudflare Queues / pg-boss) with retries, dead-letter view, and per-school
  rate limits.
- Scheduled jobs: daily absence digest to parents, fee due-date reminders (T-7, T-1, +7
  overdue), weekly bursar summary, term-end "results published" notice.
- Notification log per school with delivery status; admin can see what was sent and to whom.
- `Notifier` interface with a fake for tests (this is what Phase 11 plugs into).
- Quiet hours and a global per-school daily send cap.

**Schema:** `jobs`, `job_runs`, `notification_templates`, `notification_deliveries`.

**Out of scope:** new channels (Phase 11), marketing messages, SMS.

**Done test:** force a due-date job and confirm exactly one message per parent per
reminder (no duplicates on retry), and that a failed job retries 3× then appears in the
dead-letter view.

**Demo:** "Reminders go out on their own. You don't chase anybody."

**Sell:** included in messaging pitch.

---

## Phase 11 — Alerts: email + WhatsApp (1.5 weeks)

**Goal:** parents get absence alerts, fee reminders and result notices on WhatsApp, which
is where they actually look.

**Build**
- Email via Resend with per-school sender name and a small set of templates (absence, fee
  due, receipt, results published, invitation).
- WhatsApp Cloud API: template submission and approval workflow, per-school
  `phone_number_id`/token storage, opt-in capture per guardian, 24-hour window handling,
  delivery-status webhooks, per-school credit/usage meter.
- Channel preference per guardian (email / WhatsApp / both / off).
- Fallback rule: WhatsApp fails → email → in-app notice.
- Admin broadcast to a class, arm or all (queued through Phase 10's jobs).
- Cost visibility: messages sent this month per school, so you can bill credits.

**Schema:** `notification_channels`, `whatsapp_templates`, `guardian_preferences`,
`message_credits`, `delivery_attempts`.

**Out of scope:** SMS (later, only if a school pays), two-way WhatsApp conversations,
in-app chat.

**Done test:** mark a student absent → the primary guardian gets exactly one WhatsApp and
one email; disable WhatsApp for that guardian → email only; a failed send retries and is
logged with the provider error.

**Demo:** "Parent gets a WhatsApp at 8:30 that her son is absent — before she leaves for work."

**Sell:** yes, as a differentiator. WPSchoolPress has no WhatsApp.

---

## Phase 12 — Session rollover & promotion (1 week) — *own phase on purpose*

The most destructive operation in the product: done wrong, it duplicates every student,
wipes balances, or makes last term's results disappear. It gets a phase, a dry run and a
reversal path.

**Goal:** at the end of the session, the school promotes students to the next class with
one reviewed, reversible action.

**Build**
- Rollover wizard: choose current session → new session, review each class's promotion
  list (promote / repeat / graduate / withdraw per student), see counts before committing.
- Dry run mode: shows exactly what will change, writes nothing.
- Execute in a transaction; every action in the audit log; a one-click rollback window
  (e.g. 48h) before it's sealed.
- Rules: graduated students leave the active register but keep history; repeaters stay
  with a flag; carried-over balances handled by explicit choice (carry / write off /
  leave).
- Session archiving so old terms stay readable forever but read-only.
- Class list regeneration and parent notification of the new class.

**Schema:** `promotion_batches`, `promotion_items`, `students.status`,
`student_enrolments` (student × term × class_arm — the right long-term model).

**Out of scope:** timetable carry-over, fee structure carry-over (Phase 7 covers copying).

**Done test:** on seeded data, dry run changes nothing; commit promotes exactly the
reviewed set; results and balances for the previous term are byte-identical afterwards;
rollback restores the pre-rollover state exactly.

**Demo:** "September is one reviewed click, and last term's records are untouched."

**Sell:** trust — this is the phase that keeps a school for a second year.

---

## Phase 13 — Timetable (1 week)

**Goal:** each class and each teacher has a clash-free timetable the school can print.

**Build**
- Period definitions (start/end times, breaks) per school.
- Grid editor: days × periods × class arm, drag or click to place subject+teacher.
- Conflict detection: teacher in two places, subject twice a day, room double-booked.
- Per-teacher view ("my week") and a printable A4 timetable per class and per teacher.
- Copy a timetable from last term.

**Schema:** `periods`, `timetable_slots` (unique per class/day/period),
`teacher_load` (derived view).

**Out of scope:** substitution/absent-teacher cover, exam timetables.

**Done test:** build JSS1A's week with 12 subjects and 2 teachers; the app refuses to
place the same teacher twice in one period; print output fits one A4 page.

**Demo:** "Every class and every teacher's week, with clashes caught before they happen."

**Sell:** yes, modest — a common complaint in paper-run schools.

---

## Phase 14 — Offline attendance & marks (1.5 weeks) — *own phase on purpose*

Sync is where projects quietly die. Scoped hard: two screens, append-only, no general
conflict resolution.

**Goal:** a teacher in a building with no network marks the register and enters marks; it
syncs when the phone finds signal, with no duplicates.

**Build**
- Service worker + IndexedDB queue for exactly two flows: daily attendance and mark entry.
- Each queued write is idempotent (client-generated UUID + unique constraint server-side),
  so a retry can never double-post.
- Conflict rule, documented: last write wins per (student, date) and per (student,
  subject, component); if the server copy changed while offline, the later timestamp wins
  and the loser is kept in an audit record.
- UI: offline badge, pending count, "last synced", manual retry, and a hard warning if the
  term is locked.
- PWA install prompt and app icons; cached shell for the two offline screens only.

**Schema:** `sync_queue` (client), `write_operations` (server audit), `client_ids`
unique constraints on `attendance` and `results`.

**Out of scope:** offline for fees, results computation, report cards, messaging. No
background sync of anything else.

**Done test:** airplane mode → mark 2 classes + enter 30 marks → reload the app (still
offline, data survives) → restore network → exactly the right number of records exist, no
duplicates, and the total count matches the teacher's screen. Repeat with a forced
double-submit.

**Demo:** "No network? Mark anyway. It catches up when you walk outside."

**Sell:** yes, strong differentiator in Nigeria.

---

## Phase 15 — In-app messaging (1 week)

**Goal:** parents and teachers talk inside the app, so phone numbers never leak.

**Build**
- Threads per student–teacher pair, plus class-teacher broadcast to a class.
- Text + attachments (R2), read receipts, unread badges, moderation: admin can read
  threads and mute/suspend abusive accounts; no parent-to-parent messaging.
- Notification via Phase 10 jobs (email/WhatsApp "you have a message", rate-limited).
- Retention policy and export per thread.

**Schema:** `conversations`, `conversation_participants`, `messages`, `message_reads`.

**Out of scope:** group chats, voice notes, live chat presence.

**Done test:** parent sends a message → teacher sees unread badge and email → teacher
replies → parent sees it on the phone; a parent cannot open another family's thread by
guessing a URL.

**Demo:** "Parents ask questions in the app, not on your personal WhatsApp at 10pm."

**Sell:** yes, small.

---

## Phase 16 — Assignments & lesson materials (1.5 weeks)

**Goal:** teachers post homework and notes; students submit; teachers grade without paper.

**Build**
- Assignment: title, instructions, due date/time, max score, attachment, target class/subject.
- Student submission: file or text, one resubmission before deadline, late flag.
- Grading: score + feedback, return to student, class submission tracker (who hasn't
  submitted), CSV export.
- Lesson materials: per class+subject, ordered list of text/PDF/link/video URL; visible
  only to enrolled students.
- Storage quotas per school and file type/size limits.

**Schema:** `assignments`, `submissions`, `lesson_materials`, `storage_usage`.

**Out of scope:** plagiarism checks, peer review, quiz auto-grading (Phase 17).

**Done test:** teacher posts an assignment; a student submits a PDF from a phone; teacher
grades it; the student sees score + feedback; a late submission is flagged; an oversized
file is rejected with a clear message.

**Demo:** "Homework goes out and comes back graded, with no exercise books lost."

**Sell:** yes, to teachers.

---

## Phase 17 — CBT quiz engine (2 weeks) — *own phase on purpose*

**Goal:** a teacher builds a multiple-choice test from a question bank; students write it
on their phones, timed, and get scored automatically.

**Build**
- Question bank per school/subject/topic with difficulty and explanation.
- Quiz builder: pick questions (manual or random by topic/difficulty), marks, duration,
  shuffle questions/options, attempts allowed, window open/close, pass mark.
- Exam-mode client: one question at a time, countdown, autosave every answer,
  resume-after-drop, submit confirmation, auto-submit at deadline.
- Anti-cheat basics: server rejects late/duplicate submissions, one active attempt per
  student, question order stored per attempt, no answers in the client payload.
- Auto-grading, immediate or teacher-released results, per-question analysis (facility,
  distractor counts).
- Full audit of attempts for disputes.

**Schema:** `questions`, `question_options`, `quizzes`, `quiz_questions`,
`quiz_attempts`, `attempt_answers`, `quiz_windows`.

**Out of scope:** essay auto-grading, AI generation (post-v1), proctoring/camera,
live-session quizzes.

**Done test:** 30 students write a 20-question timed test simultaneously; kill the network
on 3 of them mid-test and confirm their answers resume; two submissions from one student
are rejected; scores match a hand key; a student who starts after the window closes is
blocked.

**Demo:** "A test that marks itself and gives you a per-question breakdown the same hour."

**Sell:** yes — exam prep is a buying trigger.

---

## Phase 18 — Analytics & reports (1 week)

**Goal:** a proprietor sees how the school is doing without asking anyone for a figure.

**Build**
- Admin dashboard: enrolment by class/gender, attendance % this term, fees collected vs
  billed, outstanding arrears, top/bottom subject performance, at-risk students.
- Reports: enrolment, attendance register, fee collection and defaulters, subject
  performance, promotion list — each exportable to CSV/XLSX/PDF.
- Student trend across terms (uses `student_enrolments`).
- Cached aggregates (materialised view or nightly job) so dashboards stay fast on Neon free.

**Schema:** `report_snapshots`, aggregate views/matviews; no new core tables.

**Out of scope:** custom report builder, cross-school benchmarking.

**Done test:** on seeded 3-term data, every dashboard figure matches the underlying CSVs;
dashboard loads in <2s on a throttled 3G profile.

**Demo:** "One screen: your school this term, in numbers."

**Sell:** yes, to proprietors and to groups.

---

## Phase 19 — Documents: ID cards, admission letters, transcripts (1 week)

**Goal:** the paperwork a school currently pays a printer for, generated in-app.

**Build**
- ID cards: student and staff, photo + QR, batch PDF, print-ready layout (common
  Nigerian card sizes), optional PVC-printer sheet layout.
- Admission letter from a template with placeholders.
- Transcript / cumulative record across terms with QR verification (reuses Phase 6).
- Certificate of completion at graduation.

**Schema:** `document_templates`, `issued_documents`.

**Out of scope:** card printer drivers, bulk postage.

**Done test:** generate 50 ID cards in one PDF with correct photos and QR codes that
resolve to the right student; a transcript shows all terms in order.

**Demo:** "ID cards, letters and transcripts in one click."

**Sell:** yes, small.

---

## Phase 20 — Expenses & simple finance (1 week)

**Goal:** the bursar records what the school spends, not just what it collects.

**Build**
- Expense categories, expense entry with receipt upload, approval by admin.
- Income/expense summary by term and category; cash book view.
- Petty cash float per user with a running balance.

**Schema:** `expense_categories`, `expenses`, `petty_cash`.

**Out of scope:** payroll, double-entry accounting, bank reconciliation, tax.

**Done test:** enter 10 expenses across 3 categories; the term summary matches a hand sum;
an unapproved expense is excluded from reports.

**Demo:** "Money in, money out, one page."

**Sell:** yes, to bursars already using a notebook.

---

## Phase 21+ — Only on paid demand

Each of these is a separate sale, not a roadmap item. Do not build one without a school
that has paid for it.

| Feature | Scope | Est. |
|---|---|---|
| Library | Catalogue, borrow/return, fines, overdue notices | 1.5 wk |
| Hostel | Boarding houses, beds, allocations, roll call | 1.5 wk |
| Transport | Routes, buses, stops, student assignment, pickup alerts | 1.5 wk |
| Multi-campus group | Group dashboard, cross-campus reporting, shared staff | 2 wk |
| Reseller / white label | Sub-tenants, custom domain, own branding, revenue split | 3 wk |
| Public API & webhooks | Read/write API keys per school, webhook subscriptions | 2 wk |
| Private instance (enterprise) | Same codebase, `TENANCY=single`, dedicated DB, deploy runbook | 2 wk + ops |

---

## 2. Sequencing notes and risks

**Two things to start on day one, because they are not code:**
1. **CAC registration + BVN + settlement account** for Paystack live keys. Test mode covers
   Phases 0–7, but go-live at Phase 8 needs this done. It is the long pole.
2. **One pilot school** (or two) recruited during Phase 1, so their real data drives Phase
   3's import wizard instead of a spreadsheet you invented.

**Do not reorder these:**
- Phase 5 before 6 (marks before report cards) — selling raw marks alone fails.
- Phase 7 before 8 — Paystack without a correct invoice/balance model just posts money
  you can't allocate.
- Phase 10 before 11 — reminders need a job runner or you'll send duplicates.
- Phase 12 after a full term of real data — rollover tested on fake data is a guess.
- Phase 13 before 14 — offline is scoped to attendance and marks, which must exist first.

**Risks by phase:**
| Risk | Phase | Mitigation |
|---|---|---|
| School refuses to migrate off Excel/paper | 3 | Import wizard + free import service for the first 3 schools |
| Wrong positions printed, parents complain | 6 | Unit tests + broadsheet review step + unpublished-until-approved |
| Bursar distrusts the balance | 7 | Receipt PDFs, opening-balance entry, hand-sheet reconciliation day |
| Lost/double payment | 8 | Idempotent webhooks, nightly reconciliation, unmatched queue |
| WhatsApp template rejected by Meta | 11 | Submit templates early; email as fallback; don't promise WhatsApp-only |
| Promotion wipes a term | 12 | Dry run + transaction + rollback window |
| Sync duplicates | 14 | Client UUIDs + unique constraints + forced double-submit test |
| Free-tier limits hit at results day | 6, 18 | Cached aggregates, queue writes, upgrade the DB before term 1 ends |

**Time budget:** the story points above assume focused building. Realistically add 30%
for debugging on real Android devices, and remember support for the first paying school
will consume 5–10 hours a week from Phase 7 onwards. At 20 schools you will need help.

---

## 3. What "done with v1" looks like

A school can, entirely in the app, and on a phone:

1. Sign up and configure itself (0–2)
2. Import its students and parents from Excel (3)
3. Take a daily register (4)
4. Enter CA and exam marks (5)
5. Publish report cards with positions (6)
6. Bill fees, take cash or a Paystack payment, print receipts (7–9)
7. Get reminders and absence alerts sent automatically (10–11)
8. Roll over to the next session safely (12)

And **you** can, on the same day: see which schools are active, what they've paid you,
and export any school's data on request.
