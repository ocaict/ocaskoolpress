import { brand } from '@/brand'
import { cn } from '@/lib/utils'

type WordmarkProps = {
  /** `ink` on light surfaces, `light` on the navy panels. */
  tone?: 'ink' | 'light'
  size?: 'sm' | 'md' | 'lg'
  className?: string
}

const sizes = {
  sm: 'text-[15px]',
  md: 'text-xl',
  lg: 'text-[27px]',
} as const

/**
 * One word, two weights: `OCAS` heavy, `KoolPress` light, same typeface, tight
 * tracking. That contrast is the whole mark — no graduation cap, no book, no
 * pencil, because every competitor uses those.
 *
 * Renders as text, so it stays crisp at 32px on a cheap Android and in one
 * colour on a printed report card.
 */
export function Wordmark({ tone = 'ink', size = 'md', className }: WordmarkProps) {
  return (
    <span
      className={cn(
        'inline-flex select-none items-baseline whitespace-nowrap font-sans leading-none tracking-wordmark',
        sizes[size],
        tone === 'light' ? 'text-white' : 'text-ink',
        className
      )}
      aria-label={brand.name}
    >
      <span className="font-extrabold">OCAS</span>
      <span className="font-light">KoolPress</span>
    </span>
  )
}
