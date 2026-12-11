import type { ReactNode } from 'react'
import { Label } from '@/components/ui/label'
import { cn } from '@/lib/utils'

/** Turns TanStack Form / Standard Schema errors into readable text. */
export function errorText(errors: unknown[]): string | null {
  const messages = errors
    .map((e) => (typeof e === 'string' ? e : e && typeof e === 'object' && 'message' in e ? String(e.message) : null))
    .filter(Boolean)
  return messages.length ? [...new Set(messages)].join(' ') : null
}

export function FieldMessage({ errors, className }: { errors: unknown[]; className?: string }) {
  const text = errorText(errors)
  if (!text) return null
  return (
    <p role="alert" className={cn('text-[13px] text-destructive', className)}>
      {text}
    </p>
  )
}

export function Field({
  label,
  htmlFor,
  hint,
  errors = [],
  children,
  className,
}: {
  label: ReactNode
  htmlFor?: string
  hint?: ReactNode
  errors?: unknown[]
  children: ReactNode
  className?: string
}) {
  return (
    <div className={cn('grid content-start gap-1.5', className)}>
      <Label htmlFor={htmlFor} className="text-[13px] font-medium">
        {label}
      </Label>
      {children}
      {errorText(errors) ? (
        <FieldMessage errors={errors} />
      ) : hint ? (
        <p className="text-[12.5px] text-muted-foreground">{hint}</p>
      ) : null}
    </div>
  )
}

/** Parses a number typed into an input; empty text becomes null. */
export function parseNumberInput(value: string): number | null {
  const trimmed = value.trim().replace(/,/g, '')
  if (trimmed === '') return null
  const n = Number(trimmed)
  return Number.isFinite(n) ? n : Number.NaN
}
