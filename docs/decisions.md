# Decisions log

Short entries, newest last. Anything surprising or hard to reverse goes here.

## Phase 0 — foundation and tenancy

**Local database is PGlite, production is Postgres.**
There is no Postgres server on the dev machine and free-tier accounts are a
signup (and a network round trip) away from a working `npm run dev`. PGlite is
real Postgres in WebAssembly: same SQL, same `pg-core` schema, stored in
`.data/pg`, no server, no account. Production will point at Neon by setting
`DATABASE_URL` and swapping the driver in `src/db/index.ts` — the schema and
every query stay as they are. Constraint to remember: **one process per data
directory**, so a standalone seed script cannot run while `npm run dev` is up.
That is why the development fixture (`src/db/dev-seed.ts`) seeds in-process.

**Migrations run from the server, not from a script.**
`drizzle-kit generate` writes SQL to `./drizzle` offline. Applying it happens
lazily on the first auth request and on the login page, cached per process.
`next build` must never open the database, so `/login` and `/dashboard` are
`force-dynamic` and the auth secret check is skipped during
`phase-production-build`.

**Instrumentation hooks cannot run the migrator.**
Next compiles `instrumentation.ts` for the edge runtime as well, and
`drizzle-orm/pglite/migrator` imports `node:crypto`, which the edge build
refuses. Migration is therefore triggered from the request path instead.

**`schoolId` and `role` are `input: false` in Better Auth.**
Better Auth will not accept them from a request body, so a client cannot
assign itself to another school or promote itself. They are written
server-side only, the first half of the tenancy rule; the second half is the
tenant-aware repository layer, which injects `schoolId` on every query.

**Email verification is off for now.**
There is no mailbox until the notifications phase. Passwords are still hashed
by Better Auth; the only thing missing is proof that the address exists. This
must not ship to paying schools — it is on the Phase 10 checklist.

**Auth secret fails loudly in production, at runtime only.**
The guard is skipped while `next build` imports the module, because no secret
is configured at build time.

## Phase 0 — tenant resolution

**Tenant is a header, not a path parse.**
`src/middleware.ts` strips `/s/<slug>` and rewrites to the real route, adding
`x-ocas-school-slug`. It deletes any incoming value for that header first, so a
client cannot choose its tenant. Routes and pages never read the slug from the
URL themselves — that would let a new page forget to.

**Middleware does not query the database.**
Edge middleware has no database handle, and on Cloudflare it has no Node
runtime. An unknown slug therefore resolves to a tenant on the header, fails
the lookup in `getTenant()`, and 404s in the page. Malformed and reserved slugs
are the only thing middleware rejects on its own, and they get a real page
(`/school-not-found`) rather than a bare 404, because a proprietor who mistyped
their own link needs to know that.

**Cross-tenant access is a 404, not a 403.**
`requireUserTenant()` 404s when the URL names a school the signed-in user does
not belong to. A 403 would confirm that the slug exists, turning the login URL
space into a directory of your customers for anyone who guesses school names.

**All school-owned queries go through `src/lib/repository.ts`.**
It exposes `inSchool(table, tenant)` and `ownedBySchool(tenant, values)`; a
caller cannot reach the table without spelling `tenant`. The first consumers
are `listSchoolUsers` / `countSchoolUsers`. Every later phase adds its
functions here rather than importing `db` in a page.

## Phase 0 — school signup

**Signup is a server action and works without JavaScript.**
`src/app/signup/actions.ts` is called through `<form action={...}>`, so the
browser posts every field and Next re-renders with errors attached when
JavaScript is off. Two consequences:

- All three steps are rendered in the HTML at all times; the stepper only
  hides panels *after* hydration (`stepped` flag). Hiding a step during SSR
  would drop its inputs from a no-JS submit.
- Shared state and types live in `signup-state.ts`, not in `actions.ts`. A
  `'use server'` module only re-exports async functions, so the initial state
  constant arrives as `undefined` on the client.

Verified by posting the form's own hidden `$ACTION_*` fields with curl, which
is what a JavaScript-free browser sends.

**Rate limits are stored in Postgres, not memory and not Redis.**
`src/lib/rate-limit.ts` keeps one row per key in `rate_limits` and bumps it
with a single `INSERT … ON CONFLICT … RETURNING`, so the increment and the read
are one statement: two instances racing on the same key cannot both see a stale
count. Windows reset against the database's `now()`, so separate servers cannot
disagree about when a window ends. Defaults: 5 school creations per hour, 40
slug checks per minute.

Rejected alternatives:

- *In-process map* (what this replaced). Free and fast, but counters vanish on
deploy and each instance counts alone, which silently multiplies the limit.
- *Upstash/Redis.* The usual answer, but it is a second service, a second set of
credentials and a second failure mode for a counter that lives comfortably in
the database we already have.
- *Cloudflare rate limiting.* Still worth adding at the edge later; it is not
portable enough to be the only layer.

The cost is one write per limited action, which is why it is only used on signup
and slug checks. Two properties to remember: lookups fail **open** (a database
outage must not block signup — it logs and allows), and `cf-connecting-ip` is
only trustworthy behind Cloudflare, so a spoofable address means a spoofable
limit. This is a speed bump against cheap abuse, not a defence against a
distributed one.

**Slug rules live in one module.**
`src/lib/slug.ts` is imported by both the wizard and the tenant middleware. A
slug a school can create must be a slug the middleware can resolve; splitting
those two rules is how you get a school nobody can reach.

**Colours are CSS variables, not a rebuild.**
`schools.colors` holds `{ primary, accent }` as hex. The shell sets
`--ocas-primary`, `--ocas-primary-hover`, `--ocas-accent` and
`--ocas-primary-ink` on its root element; Tailwind reads them as channels
(`rgb(var(--ocas-primary) / <alpha-value>)`) so alpha utilities still work.
Defaults are emitted from `brand.ts` into `:root` by the root layout, so a
school that picks nothing looks like the platform.

**Button text on a school's colour is computed, not assumed.**
A school can choose a pale primary. `readableInk()` picks white or brand ink by
WCAG luminance and sets `--ocas-primary-ink`, which the primary button uses.
Without this, one school picking yellow ships unreadable buttons.

**Compensating delete instead of a transaction.**
Creating the school and creating the admin cannot share a transaction: Better
Auth manages its own. The school row is written first (the admin needs a
school to belong to) and deleted again if account creation fails. A pre-check
on the email keeps the common case from ever reaching that path.

**No logo upload yet.**
`schools.logoUrl` exists, but uploading needs R2 credentials and a storage
interface. Every school shows a monogram until the storage phase; the wizard
does not pretend otherwise.

**Unprefixed URLs still work.**
`getTenant()` falls back to the signed-in user's school, so sidebar links do
not have to carry `/s/<slug>`. Once a user can belong to more than one school
(Phase 21 group accounts), the path prefix becomes the tie-breaker and the
fallback has to be removed.

## Phase 1 — school structure

**One current term is a database rule, not a convention.**
`academic_terms` carries a partial unique index on `school_id WHERE is_current`,
so two terms can never both be current, whatever a bug or a race does.
`setCurrentTerm` clears the old one and sets the new one inside one transaction
(clear first — setting before clearing collides with that same index). Terms
are the spine of Phases 3–9, so every later table is term-scoped rather than
date-scoped.

**Dates are stored as dates, not timestamps.**
A term starts on a day in Lagos, not at an instant in UTC. `date` columns with
`mode: 'string'` avoid the whole class of off-by-one bugs; `formatDay()` parses
them as UTC for display.

**Subjects are assigned to arms, not classes.**
`class_subjects` is keyed on `arm_id` + `subject_id` because a teacher enters
marks for JSS1 A, not "for JSS1". Re-assigning the same pair is an upsert, so a
teacher can be swapped without a delete.

**Grading is saved as a whole scheme.**
Weights only mean something when they total 100, so components and bands are
replaced wholesale in one transaction rather than edited row by row; a partial
write could leave a school unable to compute a result. Bands may not overlap
and the pass mark lives in `schools.settings`, which was already there for
exactly this kind of per-school scalars.

**Defaults are seeded lazily, on first visit to the grading page.**
Nigerian defaults (CA1 20 / CA2 20 / Exam 60, A1 75–100 down to F9 0–39,
pass mark 40) are inserted the first time a school opens grading. Signup does
not seed them: schools created before this phase would still be empty, and
signup should not grow a write per table as phases are added. Note the bug this
hid — a drizzle `select` returns an array, and `[]` is truthy, so the original
`if (!components)` check never fired and the form rendered blank.

**Setup is admin-only, and 404s for everyone else.**
The layout and every action call `requireAdminTenant()`. Actions check again
because they are endpoints: the page that rendered the button proves nothing,
and every mutation also filters by `schoolId`, so an id from another school
matches no row instead of acting on it.
