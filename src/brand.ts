/**
 * OCASKoolPress — single source of truth for brand identity.
 *
 * Nothing else in the codebase should hardcode the name, domain or colours.
 * Tailwind reads `brand.colors` in `tailwind.config.ts`, so a rebrand is this
 * file plus a domain change — not a migration.
 *
 * Written form is fixed: one word, exactly this casing (`OCASKoolPress`).
 * Spoken / WhatsApp form inserts a space: "OCAS KoolPress".
 */

export const brand = {
  /** Display and legal form. One word, exact casing, never "OCAS Kool Press". */
  name: 'OCASKoolPress',
  /** What people will say out loud and type in WhatsApp. Don't fight the space. */
  spokenName: 'OCAS KoolPress',
  /** Short form for tight spaces (app icon label, tab title on mobile). */
  shortName: 'OCAS',

  domain: 'ocaskoolpress.com',
  url: 'https://ocaskoolpress.com',
  supportEmail: 'support@ocaskoolpress.com',
  salesEmail: 'hello@ocaskoolpress.com',

  tagline: 'Every term, settled.',
  taglineAlt: 'Your school, in order.',
  description:
    'Records, attendance, results and fees for Nigerian schools — on any phone.',

  locale: 'en-NG',
  currency: 'NGN',
  currencySymbol: '\u20A6',
  timezone: 'Africa/Lagos',

  /**
   * Palette. Ink + gold: institutional enough for a proprietor, warm enough to
   * feel modern, and the gold accent survives being printed in one colour on a
   * report card.
   */
  colors: {
    /** Deep navy — sidebar, login panel, invoices. */
    ink: '#0A1633',
    /** Raised navy for hover states and section headers inside ink. */
    inkSoft: '#132A52',
    /** Primary action colour. */
    primary: '#123B8F',
    primaryHover: '#0E2F73',
    /** Accent. Use sparingly: active nav marker, one stat, badges. */
    accent: '#F2B233',
    /** Page background. Warm off-white, not grey. */
    paper: '#F6F6F3',
    surface: '#FFFFFF',
    line: '#E3E6EC',
    /** Secondary text. */
    muted: '#5A6B8C',
    success: '#0E8F5B',
    warning: '#C46A00',
    danger: '#C0342B',
  },
} as const

export type Brand = typeof brand
export type BrandColor = keyof Brand['colors']

/** `brand.colors` as CSS custom properties, for emails, PDFs and the SVG logo. */
export function brandCssVars(): Record<`--brand-${string}`, string> {
  const vars: Record<string, string> = {}
  for (const [key, value] of Object.entries(brand.colors)) {
    const kebab = key.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)
    vars[`--brand-${kebab}`] = value
  }
  return vars as Record<`--brand-${string}`, string>
}

/** Page title: "Sign in · OCASKoolPress" */
export function pageTitle(page: string): string {
  return `${page} \u00B7 ${brand.name}`
}
