import type { Config } from 'tailwindcss'

import { brand } from './src/brand'

/**
 * Colours come from `src/brand.ts` — the single source of truth.
 * Never hardcode a hex value in a component.
 *
 * Primary and accent are CSS variables so a school's own palette can override
 * them at runtime (see `src/lib/colors.ts`). They hold channels, not hex, so
 * alpha modifiers like `bg-primary/10` keep working.
 */
const config = {
  content: ['./src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        ink: brand.colors.ink,
        'ink-soft': brand.colors.inkSoft,
        primary: 'rgb(var(--ocas-primary) / <alpha-value>)',
        'primary-hover': 'rgb(var(--ocas-primary-hover) / <alpha-value>)',
        'primary-ink': 'var(--ocas-primary-ink)',
        accent: 'rgb(var(--ocas-accent) / <alpha-value>)',
        paper: brand.colors.paper,
        surface: brand.colors.surface,
        line: brand.colors.line,
        muted: brand.colors.muted,
        success: brand.colors.success,
        warning: brand.colors.warning,
        danger: brand.colors.danger,
      },
      fontFamily: {
        sans: [
          'ui-sans-serif',
          'system-ui',
          '-apple-system',
          'Segoe UI',
          'Roboto',
          'Helvetica Neue',
          'Arial',
          'sans-serif',
        ],
      },
      borderRadius: {
        xl: '0.875rem',
        '2xl': '1.125rem',
      },
      boxShadow: {
        card: '0 1px 2px rgba(10, 22, 51, 0.04), 0 8px 24px -12px rgba(10, 22, 51, 0.12)',
        lift: '0 2px 4px rgba(10, 22, 51, 0.06), 0 16px 40px -16px rgba(10, 22, 51, 0.24)',
      },
      letterSpacing: {
        wordmark: '-0.035em',
      },
    },
  },
  plugins: [],
} satisfies Config

export default config
