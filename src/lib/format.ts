import { brand } from '@/brand'

/**
 * Money is always handled as an integer number of kobo in the database and in
 * provider payloads. Formatting only happens at the edge, here.
 */
export function formatNaira(kobo: number, options?: { compact?: boolean }): string {
  const naira = kobo / 100

  if (options?.compact) {
    const compact = new Intl.NumberFormat(brand.locale, {
      notation: 'compact',
      maximumFractionDigits: 1,
    }).format(naira)
    return `${brand.currencySymbol}${compact}`
  }

  return new Intl.NumberFormat(brand.locale, {
    style: 'currency',
    currency: brand.currency,
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  }).format(naira)
}

/**
 * A calendar day ('2026-01-12') as a person reads it.
 *
 * Parsed as UTC and formatted as UTC so the day cannot slip backwards in a
 * timezone behind the server — term dates are days, not moments.
 */
export function formatDay(iso: string): string {
  const [year, month, day] = iso.split('-').map(Number)
  if (!year || !month || !day) return iso

  return new Intl.DateTimeFormat(brand.locale, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(Date.UTC(year, month - 1, day)))
}

export function formatNumber(value: number): string {
  return new Intl.NumberFormat(brand.locale).format(value)
}

export function formatPercent(value: number, digits = 0): string {
  return `${value.toFixed(digits)}%`
}
