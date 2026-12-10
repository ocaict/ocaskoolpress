import { describe, it, expect } from 'vitest'
import { normalizePhone, isValidNigerianPhone } from './phone'

describe('normalizePhone', () => {
  it('normalizes an 11-digit Nigerian number starting with 0', () => {
    expect(normalizePhone('08031234567')).toBe('08031234567')
  })

  it('strips spaces and dashes', () => {
    expect(normalizePhone('0803 123 4567')).toBe('08031234567')
    expect(normalizePhone('0803-123-4567')).toBe('08031234567')
  })

  it('converts +234 prefix to 0', () => {
    expect(normalizePhone('+2348031234567')).toBe('08031234567')
  })

  it('converts 234 prefix to 0', () => {
    expect(normalizePhone('2348031234567')).toBe('08031234567')
  })

  it('converts 10-digit number starting with 7/8/9 to 0-prefixed 11-digit', () => {
    expect(normalizePhone('8031234567')).toBe('08031234567')
    expect(normalizePhone('9091234567')).toBe('09091234567')
  })

  it('returns empty string for null/undefined', () => {
    expect(normalizePhone(null)).toBe('')
    expect(normalizePhone(undefined)).toBe('')
    expect(normalizePhone('')).toBe('')
  })
})

describe('isValidNigerianPhone', () => {
  it('accepts valid 11-digit numbers starting with 0', () => {
    expect(isValidNigerianPhone('08031234567')).toBe(true)
    expect(isValidNigerianPhone('07012345678')).toBe(true)
    expect(isValidNigerianPhone('09012345678')).toBe(true)
  })

  it('rejects numbers that are too short', () => {
    expect(isValidNigerianPhone('0803123456')).toBe(false)
  })

  it('rejects numbers starting with wrong digit', () => {
    expect(isValidNigerianPhone('06031234567')).toBe(false)
  })

  it('rejects null/undefined', () => {
    expect(isValidNigerianPhone(null)).toBe(false)
    expect(isValidNigerianPhone(undefined)).toBe(false)
  })

  it('validates normalized form of +234 numbers', () => {
    expect(isValidNigerianPhone('+2348031234567')).toBe(true)
  })
})
