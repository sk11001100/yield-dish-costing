import { TriangleAlert } from 'lucide-react'
import type { ReactNode } from 'react'
import type { Currency } from '@/core/money'
import { Roll } from '@/components/fx'
import { formatMoney, formatPercent, formatPoints } from '@/lib/format'
import { cn } from '@/lib/utils'

export function Money({ cents, currency, className, tone }: { cents: number | null | undefined; currency: Currency; className?: string; tone?: 'money' | 'muted' }) {
  if (cents === null || cents === undefined) return <span className={cn('num text-muted-foreground', className)}>—</span>
  return (
    <span className={cn('num', tone === 'money' && 'text-money', tone === 'muted' && 'text-muted-foreground', className)}>
      {formatMoney(cents, currency)}
    </span>
  )
}

/** Food-cost %: red when over the target. */
export function FoodCost({ pct, target, className, roll }: { pct: number | null | undefined; target: number; className?: string; roll?: boolean }) {
  if (pct === null || pct === undefined) return <span className={cn('num text-muted-foreground', className)}>—</span>
  const over = pct > target + 1e-6
  if (roll) return <Roll value={formatPercent(pct)} className={cn('num transition-colors', over && 'text-destructive', className)} />
  return <span className={cn('num', over && 'text-destructive', className)}>{formatPercent(pct)}</span>
}

export function OverTargetBadge({ gap, className }: { gap?: number | null; className?: string }) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 rounded-full bg-destructive-soft px-2 py-0.5 text-[11.5px] font-medium whitespace-nowrap text-destructive',
        className,
      )}
    >
      <TriangleAlert className="size-3" />
      {gap !== undefined && gap !== null ? `${formatPoints(gap)} over` : 'Over target'}
    </span>
  )
}

export function OnTargetBadge({ className }: { className?: string }) {
  return (
    <span className={cn('inline-flex items-center rounded-full bg-money-soft px-2 py-0.5 text-[11.5px] font-medium whitespace-nowrap text-money', className)}>
      On target
    </span>
  )
}

/** A small change chip: "▲ 2.0 pts". `bad` decides the colour (coral when worse, mint when better). */
export function Delta({ children, bad, className }: { children: ReactNode; bad: boolean; className?: string }) {
  return (
    <span
      className={cn(
        'num inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11.5px] font-medium',
        bad ? 'bg-destructive-soft text-destructive' : 'bg-money-soft text-money',
        className,
      )}
    >
      {children}
    </span>
  )
}

/** A thin bar showing food cost against the target line. */
export function FoodCostBar({ pct, target, className }: { pct: number | null; target: number; className?: string }) {
  const max = Math.max(0.5, target * 1.6)
  const width = pct === null ? 0 : Math.min(1, pct / max) * 100
  const targetLeft = (target / max) * 100
  const over = pct !== null && pct > target + 1e-6
  return (
    <div className={cn('relative h-1.5 w-full rounded-full bg-muted', className)} aria-hidden="true">
      <div className={cn('absolute inset-y-0 left-0 rounded-full', over ? 'bg-destructive' : 'bg-money/80')} style={{ width: `${width}%` }} />
      <div className="absolute -top-0.5 h-2.5 w-px bg-foreground/40" style={{ left: `${targetLeft}%` }} />
    </div>
  )
}
