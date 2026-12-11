import { useId } from 'react'
import { cn } from '@/lib/utils'

/** The Yield mark: a tomato-red order ticket, torn off the printer, with a Y punched through it. */
export function LogoMark({ className }: { className?: string }) {
  const id = useId()
  return (
    <svg viewBox="0 0 32 32" aria-hidden="true" className={cn('size-7 shrink-0', className)}>
      <defs>
        <mask id={id}>
          <rect width="32" height="32" fill="#fff" />
          <path d="M10.4 7.2 16 14.6l5.6-7.4M16 14.6v8.6" stroke="#000" strokeWidth="3.6" fill="none" strokeLinecap="square" />
        </mask>
      </defs>
      <path
        d="M4 1h24v26l-2 3-2-3-2 3-2-3-2 3-2-3-2 3-2-3-2 3-2-3-2 3-2-3Z"
        fill="var(--brand)"
        mask={`url(#${id})`}
      />
    </svg>
  )
}

export function Logo({ className }: { className?: string }) {
  return (
    <span className={cn('inline-flex items-center gap-2.5', className)}>
      <LogoMark />
      <span className="wide text-[19px] leading-none">Yield</span>
    </span>
  )
}
