/**
 * A small RFC-4180-ish CSV reader, enough for a school's student list.
 *
 * Handles quoted fields, escaped quotes, commas inside quotes and both LF and
 * CRLF. It deliberately does not guess delimiters or types: the caller names
 * the columns it accepts and validates every cell.
 */
export function parseCsv(input: string): string[][] {
  const text = input.replace(/^\uFEFF/, '')
  const rows: string[][] = []
  let row: string[] = []
  let cell = ''
  let quoted = false

  for (let index = 0; index < text.length; index += 1) {
    const char = text[index]

    if (quoted) {
      if (char === '"') {
        if (text[index + 1] === '"') {
          cell += '"'
          index += 1
        } else {
          quoted = false
        }
      } else {
        cell += char
      }
      continue
    }

    if (char === '"') {
      quoted = true
    } else if (char === ',') {
      row.push(cell)
      cell = ''
    } else if (char === '\n') {
      row.push(cell)
      rows.push(row)
      row = []
      cell = ''
    } else if (char === '\r') {
      // Swallow; the following \n ends the row.
    } else {
      cell += char
    }
  }

  if (cell.length > 0 || row.length > 0) {
    row.push(cell)
    rows.push(row)
  }

  // Drop completely blank trailing lines.
  return rows.filter((line) => line.some((value) => value.trim().length > 0))
}

/** Normalise a header cell: "Admission Number" → "admissionnumber". */
export const headerKey = (value: string): string =>
  value.toLowerCase().replace(/[^a-z0-9]/g, '')

/** Quote one CSV cell. */
export const csvCell = (value: string | number | null | undefined): string => {
  const text = value === null || value === undefined ? '' : String(value)
  return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text
}
