import { describe, it, expect } from 'vitest'
import { parseCsv, headerKey, csvCell } from './csv'

describe('parseCsv', () => {
  it('parses a simple CSV with header and rows', () => {
    const rows = parseCsv('name,email,classArm\nAlice,alice@x.ng,JSS1 A\nBob,bob@x.ng,JSS1 B')
    expect(rows).toEqual([
      ['name', 'email', 'classArm'],
      ['Alice', 'alice@x.ng', 'JSS1 A'],
      ['Bob', 'bob@x.ng', 'JSS1 B'],
    ])
  })

  it('handles CRLF line endings', () => {
    const rows = parseCsv('a,b\r\n1,2\r\n3,4')
    expect(rows).toEqual([['a', 'b'], ['1', '2'], ['3', '4']])
  })

  it('handles quoted fields with commas', () => {
    const rows = parseCsv('name,note\nAlice,"hello, world"\nBob,plain')
    expect(rows).toEqual([
      ['name', 'note'],
      ['Alice', 'hello, world'],
      ['Bob', 'plain'],
    ])
  })

  it('handles escaped quotes inside quoted fields', () => {
    const rows = parseCsv('name,note\nAlice,"he said ""hi"""')
    expect(rows).toEqual([
      ['name', 'note'],
      ['Alice', 'he said "hi"'],
    ])
  })

  it('strips BOM', () => {
    const rows = parseCsv('\uFEFFname,email\nAlice,alice@x.ng')
    expect(rows[0][0]).toBe('name')
  })

  it('drops blank trailing lines', () => {
    const rows = parseCsv('a,b\n1,2\n\n')
    expect(rows.length).toBe(2)
  })
})

describe('headerKey', () => {
  it('normalizes header keys', () => {
    expect(headerKey('Admission Number')).toBe('admissionnumber')
    expect(headerKey('Guardian Phone')).toBe('guardianphone')
    expect(headerKey('name')).toBe('name')
  })
})

describe('csvCell', () => {
  it('quotes cells containing commas', () => {
    expect(csvCell('hello, world')).toBe('"hello, world"')
  })

  it('quotes cells containing quotes', () => {
    expect(csvCell('he said "hi"')).toBe('"he said ""hi"""')
  })

  it('returns plain string for normal values', () => {
    expect(csvCell('hello')).toBe('hello')
    expect(csvCell(42)).toBe('42')
    expect(csvCell(null)).toBe('')
    expect(csvCell(undefined)).toBe('')
  })
})
