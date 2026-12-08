/**
 * Per-school colours.
 *
 * A school picks a primary and an accent. Both are stored as hex in
 * `schools.colors` and applied as CSS custom properties on the shell, so one
 * deployment can serve many schools without a rebuild.
 *
 * Tailwind reads `rgb(var(--ocas-primary) / <alpha-value>)`, which is why the
 * variables hold space-separated channels rather than hex.
 */
import { brand } from '@/brand'

export type SchoolPalette = {
  primary?: string
  accent?: string
}

export const PALETTE_PRESETS: { name: string; primary: string; accent: string }[] = [
  { name: 'Navy & gold', primary: '#123B8F', accent: '#F2B233' },
  { name: 'Forest & amber', primary: '#14603F', accent: '#E8A33D' },
  { name: 'Maroon & gold', primary: '#7A1F2B', accent: '#D9A441' },
  { name: 'Teal & coral', primary: '#0E6470', accent: '#F0855B' },
  { name: 'Indigo & sky', primary: '#3B3B98', accent: '#54A0D8' },
  { name: 'Slate & lime', primary: '#33415C', accent: '#9BC53D' },
]

const HEX = /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i

export function isValidHex(value: string): boolean {
  return HEX.test(value.trim())
}

/** `#123B8F` → `"18 59 143"`, ready for `rgb(var(--x) / 0.5)`. */
export function hexToChannels(hex: string): string {
  let value = hex.trim().toLowerCase()
  if (value.length === 4) {
    value = `#${value[1]}${value[1]}${value[2]}${value[2]}${value[3]}${value[3]}`
  }
  const r = parseInt(value.slice(1, 3), 16)
  const g = parseInt(value.slice(3, 5), 16)
  const b = parseInt(value.slice(5, 7), 16)
  return `${r} ${g} ${b}`
}

function channelsToHex(r: number, g: number, b: number): string {
  const to = (n: number) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, '0')
  return `#${to(r)}${to(g)}${to(b)}`
}

export function darken(hex: string, amount = 0.15): string {
  const [r, g, b] = hexToChannels(hex).split(' ').map(Number)
  return channelsToHex(r * (1 - amount), g * (1 - amount), b * (1 - amount))
}

/** WCAG relative luminance, for choosing readable text on a solid colour. */
export function luminance(hex: string): number {
  const [r, g, b] = hexToChannels(hex)
    .split(' ')
    .map(Number)
    .map((channel) => {
      const c = channel / 255
      return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
    })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

/** Text colour for a filled button in the school's primary colour. */
export function readableInk(hex: string): string {
  return luminance(hex) > 0.55 ? brand.colors.ink : '#ffffff'
}

type Vars = Record<`--ocas-${string}`, string>

/** The CSS custom properties for one school. Merged over the defaults. */
export function paletteVars(palette: SchoolPalette | null | undefined): Vars {
  const vars: Vars = {}
  const primary = palette?.primary && isValidHex(palette.primary) ? palette.primary : null
  const accent = palette?.accent && isValidHex(palette.accent) ? palette.accent : null

  if (primary) {
    vars['--ocas-primary'] = hexToChannels(primary)
    vars['--ocas-primary-hover'] = hexToChannels(darken(primary))
    vars['--ocas-primary-ink'] = readableInk(primary)
  }
  if (accent) {
    vars['--ocas-accent'] = hexToChannels(accent)
  }
  return vars
}

/** Platform defaults, derived from `brand.ts` rather than duplicated in CSS. */
export function defaultPaletteVars(): Vars {
  return {
    '--ocas-primary': hexToChannels(brand.colors.primary),
    '--ocas-primary-hover': hexToChannels(brand.colors.primaryHover),
    '--ocas-primary-ink': readableInk(brand.colors.primary),
    '--ocas-accent': hexToChannels(brand.colors.accent),
  }
}

/** `:root { ... }` for the document, so every page has a palette. */
export function rootPaletteCss(): string {
  const vars = defaultPaletteVars()
  const body = Object.entries(vars)
    .map(([key, value]) => `${key}:${value};`)
    .join('')
  return `:root{${body}}`
}
