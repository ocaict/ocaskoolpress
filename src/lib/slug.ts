/**
 * Slug rules, shared by the signup wizard and the tenant middleware.
 *
 * A slug is a school's permanent address (`/s/<slug>`), so the rules may not
 * drift between the place that creates one and the place that resolves one.
 */
export const SLUG_PATTERN = /^[a-z0-9](?:[a-z0-9-]{1,38}[a-z0-9])?$/

/**
 * Words that would shadow a real route, or that a school should not own:
 * `api`, `admin`, `www`, and anything a customer could use to impersonate
 * the platform.
 */
export const RESERVED_SLUGS = new Set([
  's',
  'api',
  'admin',
  'app',
  'www',
  'login',
  'signup',
  'register',
  'dashboard',
  'static',
  'assets',
  'support',
  'ocas',
  'ocaskoolpress',
  'billing',
  'pay',
  'status',
  'docs',
  'help',
  'mail',
  'school',
  'schools',
])

export const SLUG_MIN = 3
export const SLUG_MAX = 40

/** Lowercase, trim, and collapse spaces and underscores into hyphens. */
export function normalizeSlug(input: string): string {
  return input
    .toLowerCase()
    .trim()
    .replace(/[\s_]+/g, '-')
    .replace(/[^a-z0-9-]/g, '')
    .replace(/-{2,}/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, SLUG_MAX)
}

export type SlugCheck =
  | { ok: true; slug: string }
  | { ok: false; message: string }

export function validateSlug(raw: string): SlugCheck {
  const slug = normalizeSlug(raw)

  if (slug.length < SLUG_MIN) {
    return { ok: false, message: `Use at least ${SLUG_MIN} characters.` }
  }
  if (slug.length > SLUG_MAX) {
    return { ok: false, message: `Use at most ${SLUG_MAX} characters.` }
  }
  if (!SLUG_PATTERN.test(slug)) {
    return { ok: false, message: 'Letters, numbers and hyphens only.' }
  }
  if (RESERVED_SLUGS.has(slug)) {
    return { ok: false, message: 'That address is reserved. Pick another.' }
  }
  return { ok: true, slug }
}
