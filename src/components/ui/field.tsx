import type { InputHTMLAttributes, ReactNode, SelectHTMLAttributes } from 'react'

import { cn } from '@/lib/utils'

type FieldProps = {
  label: string
  htmlFor: string
  hint?: ReactNode
  className?: string
  children: ReactNode
}

export function Field({ label, htmlFor, hint, className, children }: FieldProps) {
  return (
    <div className={cn('space-y-1.5', className)}>
      <label htmlFor={htmlFor} className="block text-[13px] font-medium text-ink">
        {label}
      </label>
      {children}
      {hint ? <p className="text-xs leading-relaxed text-muted">{hint}</p> : null}
    </div>
  )
}

export function Select({
  className,
  children,
  ...props
}: SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select
      className={cn(
        'h-11 w-full rounded-xl border border-line bg-surface px-3 text-sm text-ink',
        'transition focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/15',
        className
      )}
      {...props}
    >
      {children}
    </select>
  )
}

export function Input({ className, ...props }: InputHTMLAttributes<HTMLInputElement>) {
  return (
    <input
      className={cn(
        'h-11 w-full rounded-xl border border-line bg-surface px-3.5 text-sm text-ink',
        'placeholder:text-muted/70',
        'transition focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/15',
        className
      )}
      {...props}
    />
  )
}
