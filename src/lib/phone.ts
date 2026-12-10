/**
 * Nigerian phone numbers are stored and compared in one shape: 11 digits,
 * starting with 0 (e.g. 08031234567).
 *
 * Parents type numbers with spaces, dashes, +234 or 234. Comparing the raw
 * strings would silently fail to link a guardian to their child, so every
 * write and every match goes through this function.
 */
export function normalizePhone(value: string | null | undefined): string {
  const digits = (value ?? '').replace(/\D/g, '')
  if (!digits) return ''

  if (digits.startsWith('234') && digits.length === 13) return `0${digits.slice(3)}`
  if (digits.length === 10 && /^[789]/.test(digits)) return `0${digits}`
  return digits
}

export function isValidNigerianPhone(value: string | null | undefined): boolean {
  return /^0[789]\d{9}$/.test(normalizePhone(value))
}
