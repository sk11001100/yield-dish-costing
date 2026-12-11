import type { ReactNode } from 'react'
import { Area, AreaChart, ResponsiveContainer, YAxis } from 'recharts'
import { Roll } from '@/components/fx'
import { cn } from '@/lib/utils'

export function Page({ children, className, wide }: { children: ReactNode; className?: string; wide?: boolean }) {
  return (
    <main className={cn('page-enter mx-auto w-full px-4 pt-7 pb-20 sm:px-6 lg:px-10 lg:pt-10', wide ? 'max-w-[1440px]' : 'max-w-6xl', className)}>
      {children}
    </main>
  )
}

/** Page title in condensed display capitals, with an optional small label above and actions on the right. */
export function PageHeader({
  title,
  description,
  actions,
  eyebrow,
}: {
  title: ReactNode
  description?: ReactNode
  actions?: ReactNode
  eyebrow?: ReactNode
}) {
  return (
    <div className="mb-8 flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
      <div className="min-w-0">
        {eyebrow && <div className="label mb-3 text-brand">{eyebrow}</div>}
        <h1 className="display text-[50px] text-foreground sm:text-[64px]">{title}</h1>
        {description && <p className="mt-2.5 max-w-2xl text-[14.5px] leading-relaxed text-muted-foreground">{description}</p>}
      </div>
      {actions && <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div>}
    </div>
  )
}

/** A raised panel with an optional header row. */
export function Panel({
  title,
  description,
  actions,
  children,
  className,
  bodyClassName,
}: {
  title?: ReactNode
  description?: ReactNode
  actions?: ReactNode
  children: ReactNode
  className?: string
  bodyClassName?: string
}) {
  return (
    <section className={cn('surface rounded-2xl', className)}>
      {(title || actions) && (
        <div className="flex items-start justify-between gap-4 border-b px-5 py-4">
          <div className="min-w-0">
            {title && <h2 className="text-[14.5px] font-semibold">{title}</h2>}
            {description && <p className="mt-0.5 text-[13px] text-muted-foreground">{description}</p>}
          </div>
          {actions && <div className="flex shrink-0 items-center gap-2">{actions}</div>}
        </div>
      )}
      <div className={cn(bodyClassName)}>{children}</div>
    </section>
  )
}

/** A headline number. The value uses the condensed display face; an optional sparkline sits underneath. */
export function Stat({
  label,
  value,
  sub,
  tone,
  trend,
  icon,
}: {
  label: ReactNode
  value: ReactNode
  sub?: ReactNode
  tone?: 'money' | 'warning'
  trend?: number[]
  icon?: ReactNode
}) {
  const color = tone === 'warning' ? 'var(--destructive)' : 'var(--money)'
  const id = `spark-${String(label).replace(/\W+/g, '')}`
  return (
    <div className="surface relative overflow-hidden rounded-2xl px-5 pt-4 pb-4">
      <div className="label flex items-center justify-between">
        <span>{label}</span>
        {icon && <span className="text-muted-foreground/70">{icon}</span>}
      </div>
      <div
        className={cn(
          'display mt-3 text-[54px]',
          tone === 'money' && 'text-money',
          tone === 'warning' && 'text-destructive',
        )}
      >
        {typeof value === 'string' || typeof value === 'number' ? <Roll value={String(value)} /> : value}
      </div>
      {sub && <div className="mt-2.5 text-[12.5px] text-muted-foreground">{sub}</div>}
      {trend && trend.length > 1 && (
        <div className="pointer-events-none absolute right-0 bottom-0 h-14 w-1/2 opacity-80" aria-hidden="true">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={trend.map((y, x) => ({ x, y }))} margin={{ top: 4, right: 0, bottom: 0, left: 0 }}>
              <defs>
                <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor={color} stopOpacity={0.28} />
                  <stop offset="100%" stopColor={color} stopOpacity={0} />
                </linearGradient>
              </defs>
              <YAxis hide domain={['dataMin', 'dataMax']} />
              <Area type="monotone" dataKey="y" stroke={color} strokeWidth={1.5} fill={`url(#${id})`} isAnimationActive={false} />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      )}
    </div>
  )
}

export function EmptyState({ icon, title, children, action }: { icon?: ReactNode; title: ReactNode; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center gap-2 px-6 py-14 text-center">
      {icon && <div className="mb-1 grid size-10 place-items-center rounded-full border bg-raised text-muted-foreground">{icon}</div>}
      <p className="text-sm font-medium">{title}</p>
      {children && <p className="max-w-sm text-[13px] text-muted-foreground">{children}</p>}
      {action && <div className="mt-2">{action}</div>}
    </div>
  )
}

/** A small monospaced label with a red square, e.g. above a section heading. */
export function Eyebrow({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <span className={cn('label inline-flex items-center gap-2 text-brand', className)}>
      <span className="size-1.5 bg-brand" />
      {children}
    </span>
  )
}
