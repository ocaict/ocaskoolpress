# School Management SaaS — Product & Build Plan

Competitor reference: WPSchoolPress (WordPress plugin).
Brand: **OCASKoolPress** (chosen by owner). Code identifiers and domain plan in §13.
Status: planning. No code yet.

---

## 1. Executive summary

WPSchoolPress is a WordPress plugin that sells for **$0 (core) + $25–$55 per add-on**, or
**$135–$175 for a bundle** — one-time payments, no subscription. That is the weak point
you can attack: it has no recurring revenue, so it has limited support capacity, no
modern UX, no offline story, and everything depends on the school's own WordPress
hosting.

You are not building "WPSchoolPress but nicer". You are building a **multi-tenant SaaS**
where a school signs up, gets its own space (`ocaskoolpress.com/s/greenfield`), imports
students
from Excel, and runs fees, attendance, results and parent communication from a phone.

The plan below covers: the full competitor feature inventory, your feature set by phase,
a genuinely $0 stack, the data model, pricing, risks, and the roadmap.

**Honest headline:** the code is the easy 40%. The other 60% is support, trust, data
protection and distribution. A $0-budget product is possible; a $0-effort one is not.

---

## 2. Competitor inventory (what WPSchoolPress actually ships)

### Core (free plugin)
- Role-based dashboards: Admin / Teacher / Student / Parent
- Classes, sections, subjects; assign teachers to class+subject
- Student, teacher and parent records; auto-generated logins
- Daily student attendance per class, absence reasons, date-wise history
- Teacher attendance (admin-managed)
- Exams, marks/grades per subject, remarks, printable result sheets
- Timetable per class
- School events / calendar / notices
- Email notifications
- Front-end dashboards on ordinary WordPress pages
- Data stored in the school's own WordPress database

### Premium add-ons (paid)
| Add-on | Price | What it does |
|---|---|---|
| Payments / Fees | $55 | One-time and installment fee plans, invoices, due-date reminders, pay from dashboard via Stripe / PayPal / Razorpay / cash, per-class paid/pending summary |
| WPS LMS | $45 | Lessons, questions, quizzes; courses; track progress |
| WPS LMS AI | $55 | Generate lessons and quizzes with Google Gemini |
| Live Classes | $35 | Schedule Zoom / Google Meet sessions from dashboard |
| Assignments | $25 | Create assignments with deadlines and marks, student submissions, online grading, feedback, countdown |
| Multi-class | $30 | One student enrolled in several classes |
| Dashboard Messaging | $30 | Internal inbox between all roles; class-wide messages |
| SMS | $30 | Absence alerts and broadcasts via Twilio / SMSLane |
| Bulk Import/Export | $30 | CSV import of students, parents, teachers; export marks |
| Front-end Registration | $30 | Public signup form (used by coaching centres, clubs) |
| Social Posts | $25 | Profile/posts feed for school, teachers, students |
| Bundle Pack | $135 | SMS + Import/Export + Registration + Messaging + Multi-class |
| Bundle + Payments | $175 | All of the above + fees |
| Mobile app | included | Branded app login flow |
| ID cards | mentioned | Student/staff ID card generation |

Notable gaps in their product: no offline mode, no WhatsApp, no CBT/exam engine, no
library/hostel/transport, no multi-campus analytics, no API, no real audit trail,
no bulk SMS cost control, dated UI, no per-school theming.

---

## 3. Your feature set

Legend: **P0** = must exist to sell. **P1** = differentiator, ship within 3 months.
**P2** = later / enterprise.

### 3.1 Foundations
- **P0** Multi-tenant schools: one deployment, one database, `school_id` on every row;
  per-school logo, colours, term dates. Tenancy resolved from host/slug at a single
  entry point (see §12.1). Path tenancy (`/s/greenfield`) at launch; subdomains later
- **P0** Auth: email/password + magic link; roles Admin, Teacher, Student, Parent, Bursar
- **P0** Parent linked to one or more children; student linked to class/arm
- **P0** Academic sessions and terms (3 terms, custom dates) — everything is term-scoped
- **P0** CSV/Excel import wizard with column mapping and validation errors
- **P0** Audit log of sensitive actions (fees, results, deletions)
- **P1** Bulk user actions, password reset via email/WhatsApp
- **P2** SSO (Google Workspace for staff), API keys, webhooks

### 3.2 Academics
- **P0** Classes, arms/sections, subjects, subject-teacher assignment
- **P0** Class teacher, capacity, promotion to next class at session end
- **P0** Timetable builder (periods x days, drag/drop or simple grid), conflict warnings
- **P0** Student profile: photo, admission no., guardian contacts, medical notes
- **P1** Multi-class enrolment, subject combinations (science/arts streams)
- **P1** Attendance by subject, not just by day

### 3.3 Attendance
- **P0** Daily register per class, present/absent/late, reason, bulk "mark all present"
- **P0** Parent/student view of history and percentage
- **P0** Absence alert (email immediately, WhatsApp/SMS optional)
- **P1** Staff attendance and simple leave requests
- **P2** QR / biometric / RFID check-in

### 3.4 Assessment & results
- **P0** Exams per term, components (CA1, CA2, exam), weights, grading scheme per school
- **P0** Mark entry grid per class+subject, offline-tolerant save, validation
- **P0** Auto-compute totals, averages, position, grade, remarks
- **P1** Branded PDF report cards with school logo, principal signature, QR verification
- **P1** Broadsheet per class, subject analysis (mean, pass rate), student trend
- **P1** CBT: timed multiple-choice tests, auto-grading, question bank, shuffle
- **P2** AI-drafted report comments from a student's results

### 3.5 Fees & finance
- **P0** Fee heads (tuition, bus, books), fee structure per class/term, discounts/scholarships
- **P0** Invoices, part payments, receipts, outstanding balance per student
- **P0** Online payment (Paystack/Flutterwave/Stripe), webhook reconciliation
- **P0** Manual/cash/bank-transfer entry with reference and bursar approval
- **P1** Installment plans, due-date reminders, defaulters list, debt report
- **P1** Expenses and simple income/expense report (schools ask for this)
- **P2** Payroll, procurement, double-entry accounting

### 3.6 Communication
- **P0** Notices/announcements targeted to school, class, role or individuals
- **P0** Email via Resend
- **P1** WhatsApp Cloud API for absence alerts, fee reminders, result release
- **P1** In-app inbox/messaging between parent and teacher (moderated, no personal numbers)
- **P1** SMS via local aggregator (Termii / Africa's Talking) with per-school credit balance
- **P2** Push notifications (PWA), SMS templates, delivery reports

### 3.7 Learning
- **P1** Assignments: create, deadline, students upload, teacher grades + feedback
- **P1** Lessons/materials: text, PDF, video link, per subject/class
- **P2** Quizzes with auto-grading and attempt limits
- **P2** Live class links (Zoom/Meet) — just store the URL, no integration cost
- **P2** Certificate generation

### 3.8 Operations & reporting
- **P1** Dashboard per role: today's attendance, fees collected this term, upcoming exams, arrears
- **P1** Reports: enrolment, attendance %, fee collection, subject performance — exportable CSV/PDF
- **P1** Documents: admission letters, receipts, ID cards (PDF)
- **P2** Library, hostel, transport routes, inventory
- **P2** Multi-campus group dashboard

### 3.9 Platform
- **P0** Mobile-first responsive + installable PWA (no app-store fees)
- **P1** Offline-capable attendance and mark entry (queue writes, sync when online)
- **P1** Per-school branding, custom domain support
- **P1** Data export (full school data as CSV/ZIP) and delete-account flow — required by law
- **P2** Subscription billing, usage limits, white-label reseller accounts

### 3.10 Differentiators to lead with
1. **WhatsApp-first parent communication** (where parents actually are)
2. **Offline attendance/marks** (real problem in low-connectivity schools)
3. **Fee collection with instant reconciliation** (schools care about money, not features)
4. **CBT + auto-graded exams** (exam prep is a buying trigger)
5. **Excel import in 5 minutes** (removes switching friction)
6. **Modern UI** — the single most visible difference from WPSchoolPress

---

## 4. Tech stack ($0-viable)

```
Frontend + backend   Next.js 15 (App Router) + TypeScript
UI                   Tailwind CSS + shadcn/ui + Recharts + Lucide icons
Database             PostgreSQL on Neon (or Supabase)
ORM                  Drizzle ORM (light, serverless-friendly migrations)
Auth                 Better Auth (self-hosted, free) or Supabase Auth
File storage         Cloudflare R2 (10 GB free, zero egress fees)
Email                Resend (3,000/month free) or Brevo (300/day)
WhatsApp             Meta WhatsApp Cloud API (free service window, per-template charges)
SMS                  Termii / Africa's Talking (paid per SMS; pass cost to schools)
Payments             Paystack + Flutterwave (local), Stripe (international)
Background jobs      Cloudflare Queues / Upstash QStash / pg-boss
PDF generation       @react-pdf/renderer or Puppeteer on a worker
AI (P2)              Google Gemini free tier via AI Studio
Hosting              Cloudflare Pages/Workers (commercial use allowed on free tier)
Monitoring           Sentry free tier + Cloudflare analytics
Testing              Vitest + Playwright
Repo/CI              GitHub Actions free tier
```

### Why these choices
- **Next.js** gives one codebase for marketing site, dashboards and API; SSR is good for
  slow phones.
- **Postgres + Drizzle** because school data is deeply relational and you will write a lot
  of joins for report cards and fee statements.
- **Better Auth / Supabase Auth** instead of building auth: password resets, sessions and
  email verification are exactly where hobby projects lose weeks.
- **Cloudflare R2** because assignment uploads and student photos will blow past free
  object storage on other providers.
- **PWA instead of native app**: $0 vs $99/year Apple + $25 Google, and one codebase.

### Paystack (replaces Flutterwave/Stripe for v1)
V1 collects fees through **Paystack only** — one gateway, one webhook, one reconciliation
path. Fees (verified Dec 2026): **1.5% + ₦100** local, ₦100 waived under ₦2,500, capped
at **₦2,000** per transaction; international cards 3.9% + ₦100; bank transfers out
₦10/₦25/₦50 by amount; dedicated virtual accounts 1% capped at ₦300. No monthly fee.
School fees settle to the **school's** bank account via a Paystack subaccount per
school — you never hold parents' money (see §12.3).

### Warning: Vercel Hobby is not commercial
Vercel's free plan forbids commercial use. For a paid product, Cloudflare Pages/Workers
free tier is the correct $0 host. If you later want Next.js on Vercel properly, budget
$20/month.

---

## 5. Zero-cost infrastructure plan

| Service | Free allowance (verify before launch) | Breaks when |
|---|---|---|
| Cloudflare Pages/Workers | ~100k requests/day, unlimited static bandwidth | Traffic spikes at results release |
| Neon Postgres | ~0.5 GB storage, autosuspend | ~1,000 students with full history |
| Supabase (alt) | 500 MB DB, 1 GB storage, 50k MAU; pauses after 1 week idle | Same |
| Cloudflare R2 | 10 GB storage | Photos/assignments for a few hundred students |
| Resend | 3,000 emails/month | ~5 schools sending weekly |
| WhatsApp Cloud API | Free service conversations in 24h window | Marketing/template messages |
| GitHub Actions | 2,000 minutes/month | Frequent CI |
| Domain | Not free (~$10–15/year) | Always |

**Reality check:** at 10 schools / 5,000 students you will be paying roughly
**$25–60/month** (database + email + a paid tier or two). Revenue from 10 schools at
₦150k/year is ~₦1.5m/year, so that is fine — but plan for it instead of being surprised.
Use `pages.dev` subdomain for launch; buy the domain when you have your first paying school.

**Backups are not optional:** nightly `pg_dump` to R2 (free) plus weekly restore test.

---

## 6. Data model (core tables)

```
schools                (id, name, slug, logo, primary_color, address, timezone,
                        grading_scheme, plan, trial_ends_at)
users                  (id, school_id, email, phone, password_hash, name, role,
                        status, last_login)
sessions_terms         (id, school_id, name, start_date, end_date, is_current)
classes                (id, school_id, name, level, next_class_id, capacity)
class_arms             (id, class_id, name, class_teacher_id)
subjects               (id, school_id, name, code, is_core)
class_subjects         (id, class_id, subject_id, teacher_id, arm_id)
students               (id, user_id, school_id, admission_no, class_arm_id,
                        dob, gender, photo_url, status, admitted_on)
guardians              (id, user_id, school_id, occupation, address)
student_guardians      (student_id, guardian_id, relationship, is_primary)
attendance             (id, school_id, student_id, class_arm_id, date, status,
                        reason, recorded_by)
exams                  (id, school_id, term_id, name, start_date, end_date)
exam_components        (id, exam_id, name, weight)          -- CA1, CA2, Exam
results                (id, exam_id, student_id, subject_id, component_id,
                        score, entered_by, updated_at)
report_cards           (id, student_id, term_id, total, average, position,
                        teacher_comment, principal_comment, published_at)
timetable_slots        (id, school_id, class_arm_id, day, period, subject_id,
                        teacher_id, start_time, end_time)
fee_heads              (id, school_id, name)
fee_structures         (id, school_id, class_id, term_id, fee_head_id, amount,
                        is_installment, due_date)
invoices               (id, student_id, term_id, total, status, due_date)
invoice_items          (id, invoice_id, fee_structure_id, amount, discount)
payments               (id, invoice_id, amount, method, reference, gateway_ref,
                        paid_at, recorded_by, status)
assignments            (id, school_id, class_subject_id, title, description,
                        due_at, max_score, attachment_url)
submissions            (id, assignment_id, student_id, file_url, submitted_at,
                        score, feedback, graded_by)
lessons                (id, school_id, class_subject_id, title, content, file_url)
questions              (id, school_id, subject_id, text, options, answer, difficulty)
quizzes                (id, class_subject_id, title, duration_minutes, published_at)
quiz_attempts          (id, quiz_id, student_id, score, started_at, submitted_at)
conversations          (id, school_id, subject, created_by)
messages               (id, conversation_id, sender_id, body, read_at)
notices                (id, school_id, title, body, audience, published_at,
                        created_by)
notifications          (id, school_id, user_id, channel, template, payload,
                        status, sent_at)
audit_logs             (id, school_id, actor_id, action, entity, entity_id,
                        before, after, created_at, ip)
```

**Tenancy rule:** every query is scoped by `school_id`. Do not rely on the UI hiding
things — enforce it in the data layer (a repository wrapper that always injects
`school_id`) and, if you use Supabase, add Row Level Security as a second wall.

---

## 7. Money

### Pricing model (suggested, adjust to your market)
| Plan | Students | Price |
|---|---|---|
| Starter | up to 200 | ₦120k–150k/year (~$80–100) |
| Growth | up to 800 | ₦300k–350k/year |
| Campus | unlimited | ₦600k+/year |
| White label / reseller | — | custom |
| Onboarding + data import | — | ₦30k–50k one-off |
| SMS / WhatsApp credits | — | sold at cost + 15–25% |

**Quote per term, collect per term.** Nigerian private schools budget by term (they
collect fees three times a year), so ₦40k–50k/term for ≤200 students lands far better
than ₦130k/year asked for in September when cash is tight. Annual upfront is offered as a
discount (pay 3 terms, get the 3rd at ~10% off), never as the only option.

### Why you can charge while WPSchoolPress charges $175 once
Schools compare against hosting ($60/yr), a developer ($200 per change), and the cost of
a records clerk. Your pitch is: hosting, backups, updates, WhatsApp, support and a phone
app — for less than one term's stationery budget. Keep a one-time "setup" fee so the
first month is cash-positive.

### Unit economics at small scale
- 20 schools x ₦200k/year ≈ ₦4m/year
- Infra at that size ≈ $40–80/month ≈ ₦1.2m/year
- Net before your time: roughly ₦2.5m/year. Support is what eats the rest.
- Do not promise 24/7 support at ₦150k/year pricing; publish support hours.

---

## 8. Honest feedback (read this twice)

1. **Feature parity is the wrong goal.** WPSchoolPress has 20+ features because it sells
   add-ons piecemeal. A school does not buy "features"; it buys *fees collected*,
   *results published*, *parents informed*. Build those three excellently before anything
   else. A half-finished 25-module app sells nothing.

2. **$0 infra is real; $0 everything is not.** You will spend 300–600 hours. Value that
   honestly. The free tiers also fail exactly when you are winning: results day, fee
   deadlines, first term. Design for that (queue writes, caching, read replicas later).

3. **Support is the product.** Schools will call you on WhatsApp at 9pm before report
   cards are due. If you sell 30 schools alone, support will consume your build time.
   Publish support hours, build a help centre, and template the 20 questions you get
   repeatedly. Charge for onboarding.

4. **Distribution beats code.** In most markets schools buy through proprietors'
   associations, church/mosque networks, education consultants and word of mouth. Plan
   school visits and WhatsApp demos from day one, not month six. Local incumbents
   (Edves, Schooltry, SAFSIMS in Nigeria; Fedena/OpenSIS/Classe365 globally) have sales
   teams and years of trust.

5. **You are handling minors' data — act like it.** Get a written data-processing
   agreement with each school, minimise what you collect, encrypt at rest, restrict staff
   access, support export and deletion, and document a breach plan. Depending on your
   market that is NDPR (Nigeria), GDPR (EU), POPIA (South Africa), FERPA (US). One
   careless spreadsheet of parents' phone numbers can end the company.

6. **Do not fork WPSchoolPress.** The free plugin is GPL so forking is legal, but you
   inherit a dated architecture, you must keep it GPL, you cannot use their name or
   branding, and the paid add-on code is not yours to build a business on without risk.
   Clean build, different name, different architecture.

7. **Charge from the first school.** Free pilots attract schools that never convert and
   generate the most support. Offer 50% off for the first three schools in exchange for a
   testimonial and a referral, not for free.

8. **Pick a niche before you pick features.** "All schools" loses to "private secondary
   schools with 100–600 students in one city". You can expand after you own a segment.

9. **Your real moat is trust + data + workflow fit**, not the app. Once a school's
   results history and fee records live in your system, switching is painful. That works
   in your favour only if your data export is honest — which is also the ethical thing
   to do.

10. **Plan for the day a school leaves** (end of session, non-renewal). Export,
    archive, delete on request. Handling this well is what makes referrals.

---

## 9. Roadmap

Detailed, one-feature-per-phase plans (goals, schema, out-of-scope, done tests, demo
scripts) live in **`IMPLEMENTATION_PLAN.md`** in the project root. That file is the build
order; this is the summary.

| Milestone | Phases | Weeks | Meaning |
|---|---|---|---|
| A. Records | 0–4 | 5 | Students, staff and daily attendance live in the app |
| B. A whole term | 5–7 | 5 | Marks, report cards, fees — **the sellable v1** |
| C. Money online | 8–10 | 3 | Paystack subaccounts, DVA reconciliation, automation |
| D. Communication | 11–13 | 3.5 | WhatsApp/email, safe rollover, timetable |
| E. Teaching | 14–17 | 6 | Offline, messaging, assignments, lessons, CBT |
| F. Trust & scale | 18–21 | 3+ | Analytics, documents, expenses, then on-demand modules |

Phases that touch money or can destroy data get their **own** phase and their own test:
Paystack (8), session rollover (12), offline sync (14), CBT (17).

Total to a credible v1 (Phases 0–9): **13 weeks** of focused work, ~15–17 with real-device
debugging and the Paystack/CAC onboarding wait. Full feature set: **6–8 months**.

---

## 10. What I would cut from v1
- Social posts feed (nobody buys a school app for a feed)
- Library, hostel, transport, inventory (P2, and only if a specific school pays)
- Native iOS/Android apps (PWA first)
- Payroll and full accounting
- Multi-campus and reseller tooling
- Live class integration (store a Zoom link; do not build an integration)

---

## 11. Immediate next steps
Decided: **Nigeria, NGN, Paystack, multi-tenant SaaS only, no per-school installs, no
Electron/Capacitor in v1.** Build order is `IMPLEMENTATION_PLAN.md`.

1. Start **CAC registration + Paystack account** (test keys unblock everything, live keys
   need KYC — it is the long pole).
2. Recruit 1–2 pilot schools during Phase 1; their real Excel file drives Phase 3.
3. Execute **Phase 0** from `IMPLEMENTATION_PLAN.md` and pass its gate checklist.
4. Demo Phases 0–4 to five proprietors in week 5, take deposits — do not wait for Phase 9.
5. Price it per term (₦40k–50k/term for ≤200 students) and ask for the first term upfront.

---

## 12. Locked architecture decisions

### 12.1 Tenancy: multi-tenant SaaS (one app for all schools)
**Decision: build multi-tenant, not a per-school install.** Reasons:

| | Multi-tenant (chosen) | Per-school install |
|---|---|---|
| Free-tier hosting | One deployment, works on $0 | One DB per school — Supabase free allows 2 projects, so it fails at school #3 |
| Revenue | Recurring subscription | One-time licence (the WPSchoolPress trap) |
| Updates/security | Deploy once, everyone patched | N migrations, N backup checks, N broken cPanel setups |
| Support | You debug your own server | You debug the school's hosting, PHP version, DNS |
| Sales friction | School signs up today | School needs a developer to "set it up" → deal stalls |

Per-school installs also put you back in WPSchoolPress's exact weak position: the
product breaks when the customer's hosting breaks, and you have no recurring revenue to
pay for support. Sell **a service**, not a script.

**Escape hatch (Phase 5, priced high):** a large private school, a government body or a
group demanding data residency can buy a *private instance* — same codebase, own
database, deployed on their infra or a paid region. Price it ₦2m+/year. Never the default.

To keep both possible, build these rules in from Phase 0:
- `school_id` on every table, and **one** repository/query layer that injects it. Never
  trust the client, never let a route take `school_id` from the request body.
- Tenant resolution in exactly one place: middleware reads host (or `/s/:slug`) → school
  → puts `schoolId` in the request context. Everything downstream reads that context.
- `TENANCY=multi|single` env switch: single mode pins the school, hides signup, uses one DB.
- Zero school-specific strings, colours or file paths in code. All from the `schools` row;
  storage keys prefixed `schools/{id}/`.
- Every background job, email and webhook payload carries `school_id`.
- Platform super-admin role exists from day 0 (for support), exposed to nobody.

### 12.2 Subdomains are not free on Cloudflare Pages (verified)
Cloudflare **Pages does not support wildcard custom domains** — `*.ocaskoolpress.com` cannot be
attached to a Pages project (confirmed in Cloudflare's docs/known issues and community
threads, still true in 2026). Options:

1. **Workers with Static Assets** (the Pages successor) + a `*.ocaskoolpress.com/*` route and a
   wildcard DNS record — supported, free tier ~100k requests/day. This is the right target.
2. **Path tenancy** `/s/greenfield` — zero infrastructure work, works today, launch on this.
3. A tiny front-door Worker proxying `*.ocaskoolpress.com` → the app. Costs requests, adds a hop.

**Do not block launch on subdomains.** Parents do not care about the URL; schools care
about their logo and their own domain. Sell `portal.greenfield.edu.ng` (a CNAME, which
Pages supports one-by-one, and which the API can automate) as a paid feature later.

### 12.3 Payments: Paystack, with money going to the school
- **One gateway in v1.** Paystack covers cards, transfer, USSD and virtual accounts in
  NGN. Adding Flutterwave/Stripe doubles the reconciliation surface for no early revenue.
- **Never collect school fees into your own account.** That is unlicensed fund handling
  and an instant trust problem. Create a **Paystack subaccount per school** (their
  settlement bank details), store `paystack_subaccount_code` on the `schools` row, and
  initialize every parent payment with that `subaccount`. Paystack settles the school's
  share to the school's bank and your platform charge (`percentage_charge` or
  `transaction_charge`) to yours.
- **Bill the subscription separately** (Paystack Invoices/Payment Page to the school), not
  by skimming parent fees. Cleaner accounting, no per-transaction margin to defend, and
  it survives schools that collect mostly cash.
- **Cash and bank transfer are still the majority** in most schools. The manual payment
  flow (bursar records, reference, approval, receipt) matters more than checkout polish.
  Build it first, gateway second.
- **Reconciliation rules:** store amounts as integer kobo (never floats); verify every
  payment server-side; treat `charge.success` webhooks as the source of truth, not the
  redirect callback; make webhook handling idempotent on `reference`; handle abandoned
  (`pending` → `expired`), duplicates, refunds, disputes; give bursars a failed-payments view.
- **KYC blocker to plan for:** live keys need CAC registration, BVN and a settlement
  account. Test mode is enough for the whole build — start the registration early because
  it is the long pole, not the code.
- **Phase 2.5 differentiator:** Paystack Dedicated Virtual Accounts (1%, capped ₦300) give
  each student a unique account number, so a parent's bank transfer auto-matches the right
  student. This removes the bursar's single biggest daily headache. Requires Paystack
  approval — queue it once Phase 2 ships.

### 12.4 Phased delivery: rules that make it work
The phase plan in §9 stands. The rules that decide whether it succeeds:

1. **Each phase ends in one deployable, demoable increment** a real school could use that
   week — not "50% of the fee module".
2. **No phase starts with the previous phase's bugs open**, and scope is frozen per phase.
   Write the acceptance test before building: "a class teacher marks 40 students present
   in under 30 seconds on a phone, then sees the percentage."
3. **Integrations live behind interfaces from day one:** `PaymentProvider`, `Notifier`
   (email/WhatsApp/SMS), `Storage`, `PdfRenderer` — each with a fake local implementation.
   This is what lets you build and test Phases 1–2 without any API keys or network.
4. **Feature flags per school**, so a half-built module is visible to nobody.
5. **Migration discipline:** every phase ships its own Drizzle migration; never edit an
   applied migration; keep a seed script per phase for demo data.
6. **Test the arithmetic, not the buttons.** Grading, positions, fee balances and
   outstanding totals must have unit tests — one wrong position or balance loses a school.
   Playwright covers five critical flows only.
7. **Sell during Phase 1, not after Phase 4.** Demo the working slice, take a deposit, and
   let the pilot school's real data drive Phase 2 priorities.

### 12.5 Electron and Capacitor: later, but keep the door open cheaply
- **Electron: skip it.** No parent or teacher installs a desktop app; schools that ask for
  "desktop" mean "works on the office computer", which a browser already does. Electron
  also means code signing certificates, ~100 MB installers and auto-update infrastructure
  — real money, for zero extra capability.
- **Capacitor: only when a paying school asks to be in the Play Store.** It is a thin
  wrapper over the same PWA (~1–2 weeks), and costs $25 one-time for Google plus $99/year
  for Apple. PWA install, offline and camera already cover the need before that.
- **Cheap decisions now that protect both options later:**
  - All business logic on the server behind `/api/v1` with versioned REST/JSON.
  - **Token auth (bearer) as well as cookies**, plus permissive CORS for `app://` and
    `capacitor://` origins. Cookie-only auth is the usual reason PWA→Capacitor ports stall.
  - Offline queue in IndexedDB + service worker from Phase 1 — reused unchanged by Capacitor.
  - Serve files and PDFs as URLs, never as generated downloads.
  - No browser-only dependency without a fallback (print, camera, notifications).
- **The real "desktop" opportunity in this market is a school LAN server** for schools with
  bad internet — an offline-first local install that syncs when it can. That is a Phase 5
  enterprise SKU, not a v1 feature, and only if a school pays for it.
- **Offline limits to write down now:** offline is supported for *attendance* and *mark
  entry* only, append-only, last-write-wins per (student, date) and (student, subject,
  component). A general offline sync engine with conflict resolution is a project of its own
  and will sink the timeline.

### 12.6 Decisions summary
| Question | Decision |
|---|---|
| Multi-tenant or per school? | Multi-tenant SaaS; private instance as a Phase 5 paid SKU |
| Subdomains? | Path tenancy at launch; Workers wildcard later; school's own domain as a paid add-on |
| Gateway | Paystack only, subaccount per school, subscription billed separately |
| Who holds fee money? | The school's bank account, never yours |
| Build order | Phases as in §9, frozen scope, sell during Phase 1 |
| Desktop / mobile | PWA now; Capacitor on demand; Electron no; LAN server as enterprise SKU |

---

## 13. Brand and naming

**Brand:** OCASKoolPress. Chosen by the owner; treat it as fixed.

### Written form
- **Display / legal:** `OCASKoolPress` — one word, exactly this casing.
- **Spoken and in WhatsApp messages:** "OCAS KoolPress" (people will insert the space; do
  not fight it).
- **Never:** `Ocaskoolpress`, `OCAS Kool Press`, `OCAS-KoolPress`, `OCKP` in front of a
  customer.
- **Tagline:** "Every term, settled." Alternatives: "Your school, in order."

### Domains and addresses
| Use | Address |
|---|---|
| Marketing site | `ocaskoolpress.com` |
| App (multi-tenant) | `ocaskoolpress.com/s/:slug` at launch; wildcard later (§12.2) |
| Nigerian presence | `ocaskoolpress.ng` (redirect to .com) |
| Email | `hello@ocaskoolpress.com`, `support@`, `billing@` (Resend + Cloudflare Email Routing) |
| QR verification base | `ocaskoolpress.com/verify/:token` |
| Short option if the wordmark is too long in print | `ockp.ng` (redirect only, never the brand) |

### Code identifiers (brand must appear in ONE config file)
| Thing | Value |
|---|---|
| Repo / folder | `ocaskoolpress` |
| npm package scope | `@ocas/*` (short scope; long prefixes are painful in imports) |
| Database | `ocas_dev`, `ocas_staging`, `ocas_prod` |
| Cloudflare Worker | `ocas-web` |
| R2 buckets | `ocas-assets`, `ocas-backups` |
| Env prefix | `OCAS_` |
| Config source of truth | `src/brand.ts` — `{ name, shortName, domain, supportEmail, colors }` |
| Tenancy path | `/s/:slug` (unchanged) |

Nothing in the schema, routes or file paths carries the brand name. Renaming later must
cost one file and a domain change, not a migration.

### Logo direction
Wordmark, not an icon-first mark: `OCAS` set in a heavier weight and `KoolPress` in a
lighter weight of the same face, tight tracking, one accent colour. It must read at 32px
on a cheap Android and in one colour on a printed report card. No graduation-cap, no
book, no pencil — every competitor uses those.

### Known naming risk (recorded, not re-litigated)
`KoolPress` is phonetically and visually close to **WPSchoolPress**, and "Press" reads as
"WordPress plugin" to anyone in that ecosystem. Two consequences to manage deliberately:

1. **Do not market or describe the product as a WordPress plugin or a "SchoolPress"
   alternative** in comparison pages or ads. Different product category, different
   architecture — say so plainly where it matters, and never use their mark in ad copy.
2. **Own the domain and handles early.** Register `ocaskoolpress.com` + `.ng`, the
   Instagram/X/TikTok handles and the Play Store listing now, even before launch, so the
   name is defensible and nobody squats it between now and Phase 8.

The legal position (trademark search at the Nigerian Registry, classes 9 and 42) is worth
₦20k of a lawyer's time before you print 10,000 receipts with the name on them.
