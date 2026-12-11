import { useMutation, useQueryClient, useSuspenseQuery } from '@tanstack/react-query'
import { createFileRoute, Link } from '@tanstack/react-router'
import { ArrowRight, ArrowUpRight, Check, CircleCheck, FileSpreadsheet, Loader2, TriangleAlert, Upload, Wand2 } from 'lucide-react'
import type { CSSProperties } from 'react'
import { toast } from 'sonner'
import { TrendLine } from '@/components/charts'
import { Roll, Ticket } from '@/components/fx'
import { Delta } from '@/components/money'
import { EmptyState, Page, PageHeader, Panel, Stat } from '@/components/page'
import { Button } from '@/components/ui/button'
import type { Currency } from '@/core/money'
import { can } from '@/core/permissions'
import type { DashboardData } from '@/functions/dashboard'
import { updateMenuPriceFn } from '@/functions/menu'
import { toastError } from '@/lib/errors'
import { formatDate, formatMoney, formatPercent, formatPeriod, formatPoints, formatSignedPercent, plural } from '@/lib/format'
import { COSTING_KEYS, dashboardQuery } from '@/lib/queries'

export const Route = createFileRoute('/_app/dashboard')({
  loader: ({ context }) => context.queryClient.ensureQueryData(dashboardQuery),
  head: () => ({ meta: [{ title: 'Dashboard · Yield' }] }),
  component: Dashboard,
})

function greeting(): string {
  const h = new Date().getHours()
  return h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening'
}

const monthShort = (m: string) => new Date(`${m}-01T00:00:00Z`).toLocaleDateString('en-US', { month: 'short', timeZone: 'UTC' })
const today = () => new Date().toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' })
const wholeMoney = (cents: number, currency: Currency) => formatMoney(cents, currency).replace(/\.\d\d$/, '')

function Dashboard() {
  const { viewer } = Route.useRouteContext()
  const { data } = useSuspenseQuery(dashboardQuery)
  const { currency, money } = data
  const firstName = viewer.user.name.split(' ')[0]
  const trendNow = data.trend.at(-1)
  const trendStart = data.trend[0]
  const pctAxis = percentAxis([...data.trend.map((t) => t.foodCostPct ?? data.defaultTargetPct), data.defaultTargetPct])
  const foodCostMove = trendNow?.foodCostPct != null && trendStart?.foodCostPct != null ? trendNow.foodCostPct - trendStart.foodCostPct : null
  const costMove = trendNow ? trendNow.costIndex - 1 : null
  const maxRise = Math.max(...data.risers.map((r) => r.change), 0.01)

  return (
    <Page wide>
      <PageHeader
        eyebrow={today()}
        title={
          <>
            {greeting()}, <span className="text-brand">{firstName}</span>
          </>
        }
        description={
          money
            ? `Here’s how ${viewer.organization.name}’s menu is doing${data.period ? `, with sales from ${formatPeriod(data.period)}` : ''}.`
            : `Recipe costs and supplier prices for ${viewer.organization.name}.`
        }
        actions={
          <>
            <Button asChild variant="outline" size="sm">
              <Link to="/import">
                <Upload /> Import prices
              </Link>
            </Button>
            <Button asChild size="sm">
              <Link to="/recipes">
                Recipes <ArrowRight />
              </Link>
            </Button>
          </>
        }
      />

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {money ? (
          <>
            <Stat
              label="Menu food cost"
              value={money.foodCostPct === null ? '—' : formatPercent(money.foodCostPct)}
              tone={money.foodCostPct !== null && money.foodCostPct > data.defaultTargetPct ? 'warning' : undefined}
              sub={`Target ${formatPercent(data.defaultTargetPct, 0)} · weighted by sales`}
              trend={data.trend.map((t) => t.foodCostPct ?? 0)}
            />
            <Stat
              label="Gross margin per month"
              value={money.monthlyMarginCents === null ? '—' : wholeMoney(money.monthlyMarginCents, currency)}
              tone="money"
              sub={money.monthlyRevenueCents ? `On ${wholeMoney(money.monthlyRevenueCents, currency)} of food sales` : 'Add sales counts to see this'}
            />
            <Stat
              label="Dishes over target"
              value={
                <>
                  <Roll value={String(money.overTarget.length)} />
                  <span className="text-[24px] text-muted-foreground"> / {data.counts.dishes}</span>
                </>
              }
              tone={money.overTarget.length ? 'warning' : undefined}
              sub={money.overTarget.length ? 'Each has a suggested price' : 'Every dish is on target'}
            />
          </>
        ) : (
          <>
            <Stat label="Dishes on the menu" value={data.counts.dishes} sub={`${plural(data.counts.preps, 'batch recipe')}`} />
            <Stat label="Ingredients" value={data.counts.ingredients} sub="With supplier prices" />
            <Stat
              label="Recipes with missing costs"
              value={data.incomplete.length}
              tone={data.incomplete.length ? 'warning' : undefined}
              sub={data.incomplete.length ? 'See below' : 'Every line is costed'}
            />
          </>
        )}
        <Stat
          label="Ingredient cost since June"
          value={costMove === null ? '—' : formatSignedPercent(costMove)}
          tone={costMove !== null && costMove > 0.005 ? 'warning' : 'money'}
          sub="Same recipes and sales mix"
          trend={data.trend.map((t) => t.costIndex)}
        />
      </div>

      <div className="mt-4 grid gap-4 xl:grid-cols-[minmax(0,1.65fr)_minmax(0,1fr)]">
        <Panel>
          <div className="flex flex-wrap items-end justify-between gap-4 px-6 pt-5">
            <div>
              <p className="text-[13px] text-muted-foreground">{money ? 'Menu food cost, month by month' : 'Cost of the menu since June'}</p>
              <div className="mt-2 flex items-baseline gap-3">
                <span className="display text-[44px] leading-none">
                  {money ? (trendNow?.foodCostPct != null ? formatPercent(trendNow.foodCostPct) : '—') : costMove !== null ? formatSignedPercent(costMove) : '—'}
                </span>
                {money && foodCostMove !== null && (
                  <Delta bad={foodCostMove > 0}>
                    {foodCostMove > 0 ? '▲' : '▼'} {formatPoints(Math.abs(foodCostMove)).replace(/^[+−]/, '')} since June
                  </Delta>
                )}
              </div>
            </div>
            <p className="max-w-xs text-[12.5px] leading-relaxed text-muted-foreground">
              Today’s recipes{money ? ' and menu prices' : ''} at each month’s supplier prices.
              {money && ' The dashed line is your target.'}
            </p>
          </div>
          <div className="px-3 pt-3 pb-4">
            {money ? (
              <TrendLine
                height={250}
                data={data.trend.map((t) => ({ x: t.month, y: t.foodCostPct }))}
                formatX={monthShort}
                tooltipLabel={(m) => formatPeriod(m)}
                formatY={(v) => formatPercent(v)}
                reference={data.defaultTargetPct}
                referenceLabel={`Target ${formatPercent(data.defaultTargetPct, 0)}`}
                domain={[pctAxis.lo, pctAxis.hi]}
                ticks={pctAxis.ticks}
              />
            ) : (
              <TrendLine
                height={250}
                data={data.trend.map((t) => ({ x: t.month, y: t.costIndex - 1 }))}
                formatX={monthShort}
                tooltipLabel={(m) => formatPeriod(m)}
                formatY={(v) => formatSignedPercent(v)}
                reference={0}
              />
            )}
          </div>
          {trendStart && trendNow && (
            <p className="border-t px-6 py-3.5 text-[13px] text-muted-foreground">
              Since June, the same plates cost <span className="num text-foreground">{formatSignedPercent(trendNow.costIndex - 1)}</span> more to make
              {money && trendStart.foodCostPct !== null && trendNow.foodCostPct !== null ? ', without a single price change on the menu.' : '.'}
            </p>
          )}
        </Panel>

        {money ? (
          <NeedsAttention items={money.overTarget} currency={currency} canPrice={can(viewer.role, 'editMenuPrices')} />
        ) : (
          <Panel title="Recipes with missing costs" bodyClassName="divide-y">
            {data.incomplete.length === 0 ? (
              <EmptyState icon={<CircleCheck className="size-5" />} title="Every recipe line has a cost" />
            ) : (
              data.incomplete.map((r) => (
                <Link key={r.id} to="/recipes/$id" params={{ id: r.id }} className="block px-5 py-3 hover:bg-white/[0.025]">
                  <span className="block text-[13.5px] font-medium">{r.name}</span>
                  <span className="block text-xs text-destructive">{r.problem}</span>
                </Link>
              ))
            )}
          </Panel>
        )}
      </div>

      <div className="mt-4 grid gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <Panel title="Biggest price rises" description="Per unit, last 90 days · ingredients used on the menu">
          {data.risers.length === 0 ? (
            <EmptyState title="No price changes in the last 90 days" />
          ) : (
            <ul className="px-2 py-2">
              {data.risers.map((m) => (
                <li key={m.id}>
                  <Link to="/ingredients/$id" params={{ id: m.id }} className="grid grid-cols-[minmax(0,1fr)_120px_56px] items-center gap-4 rounded-lg px-3 py-2.5 hover:bg-white/[0.03]">
                    <span className="min-w-0">
                      <span className="block truncate text-[13.5px]">{m.name}</span>
                      <span className="block truncate text-xs text-muted-foreground">
                        {m.dishes.slice(0, 2).join(', ')}
                        {m.dishes.length > 2 ? ` +${m.dishes.length - 2}` : ''}
                      </span>
                    </span>
                    <span className="h-1.5 rounded-full bg-white/[0.05]">
                      <span className="block h-1.5 rounded-full bg-destructive/80" style={{ width: `${Math.max(4, (m.change / maxRise) * 100)}%` }} />
                    </span>
                    <span className="num text-right text-[13px] text-destructive">{formatSignedPercent(m.change)}</span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Panel>

        <Panel
          title="Latest price import"
          actions={
            <Button asChild variant="ghost" size="sm" className="text-muted-foreground">
              <Link to="/import">
                Import a price list <ArrowUpRight />
              </Link>
            </Button>
          }
        >
          {!data.lastImport ? (
            <EmptyState icon={<FileSpreadsheet className="size-5" />} title="No imports yet">
              Upload a supplier price list (CSV or Excel). Every dish is recalculated.
            </EmptyState>
          ) : (
            <div className="px-5 py-4">
              <div className="flex items-start gap-3">
                <span className="grid size-10 shrink-0 place-items-center rounded-xl border bg-raised text-brand">
                  <FileSpreadsheet className="size-4" />
                </span>
                <div className="min-w-0">
                  <p className="truncate text-[13.5px] font-medium">{data.lastImport.fileName}</p>
                  <p className="text-xs text-muted-foreground">
                    {data.lastImport.supplierName ?? 'Supplier'} · {formatDate(data.lastImport.createdAt)} · {plural(data.lastImport.updatedCount, 'price')} updated
                  </p>
                </div>
              </div>
              <div className="mt-4 rounded-xl border bg-white/[0.02]">
                <p className="border-b px-4 py-2.5 text-[11.5px] font-medium tracking-[0.06em] text-muted-foreground uppercase">Dishes that cost more</p>
                {data.lastImport.marginDrops.length === 0 ? (
                  <p className="px-4 py-3 text-[13px] text-muted-foreground">No dish cost went up by more than half a cent.</p>
                ) : (
                  <ul className="divide-y">
                    {data.lastImport.marginDrops.slice(0, 5).map((d) => (
                      <li key={d.recipeId} className="flex items-center gap-3 px-4 py-2.5 text-[13px]">
                        <span className="min-w-0 flex-1 truncate">{d.name}</span>
                        <span className="num text-muted-foreground">
                          {formatMoney(d.costBefore, currency)} → <span className="text-foreground">{formatMoney(d.costAfter, currency)}</span>
                        </span>
                        {d.overTargetAfter && <TriangleAlert className="size-3.5 text-destructive" aria-label="Over target" />}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          )}
        </Panel>
      </div>

      {money && data.incomplete.length > 0 && (
        <Panel title="Recipes with missing costs" className="mt-4" bodyClassName="divide-y">
          {data.incomplete.map((r) => (
            <Link key={r.id} to="/recipes/$id" params={{ id: r.id }} className="flex items-start gap-3 px-5 py-3 hover:bg-white/[0.025]">
              <TriangleAlert className="mt-0.5 size-4 text-destructive" />
              <span>
                <span className="block text-[13.5px] font-medium">{r.name}</span>
                <span className="block text-xs text-muted-foreground">{r.problem}</span>
              </span>
            </Link>
          ))}
        </Panel>
      )}
    </Page>
  )
}

type OverTarget = NonNullable<DashboardData['money']>['overTarget']

/** Dishes over target, worst first, each with its suggested price and (for the owner) a one-click fix. */
function NeedsAttention({ items, currency, canPrice }: { items: OverTarget; currency: Currency; canPrice: boolean }) {
  const queryClient = useQueryClient()
  const reprice = useMutation({
    mutationFn: (v: { recipeId: string; menuPriceCents: number }) => updateMenuPriceFn({ data: v }),
    onSuccess: async (_r, v) => {
      toast.success(`Price updated to ${formatMoney(v.menuPriceCents, currency)}.`)
      await Promise.all(COSTING_KEYS.map((key) => queryClient.invalidateQueries({ queryKey: key })))
    },
    onError: toastError,
  })

  return (
    <Panel
      title={
        <span className="flex items-center gap-2">
          Needs attention
          {items.length > 0 && <span className="num rounded-full bg-destructive-soft px-1.5 text-[11px] text-destructive">{items.length}</span>}
        </span>
      }
      description="Food cost above target, worst first"
      actions={
        <Button asChild variant="ghost" size="sm" className="text-muted-foreground">
          <Link to="/menu">
            Menu pricing <ArrowUpRight />
          </Link>
        </Button>
      }
    >
      {items.length === 0 ? (
        <EmptyState icon={<CircleCheck className="size-5" />} title="Every dish is on target" />
      ) : (
        <div className="relative px-4 pt-6 pb-5">
          {/* The ticket rail the slips hang from */}
          <div className="absolute inset-x-3 top-3 h-2 rounded-full bg-gradient-to-b from-white/30 via-white/12 to-white/5 shadow-[0_2px_4px_oklch(0_0_0/0.5)]" />
          <ul className="relative grid gap-3">
            {items.map((d, i) => {
              const pending = reprice.isPending && reprice.variables?.recipeId === d.id
              const done = reprice.isSuccess && reprice.variables?.recipeId === d.id
              return (
                <li key={d.id} className="rise" style={{ '--i': i, rotate: `${i % 2 ? 0.6 : -0.5}deg` } as CSSProperties}>
                  <Ticket small innerClassName="px-4 pt-3.5 pb-3.5">
                    <div className="flex items-center gap-3">
                      <span className="num self-start pt-1 text-[11px] text-ink-muted">#{String(i + 1).padStart(2, '0')}</span>
                      <div className="min-w-0 flex-1">
                        <Link to="/recipes/$id" params={{ id: d.id }} className="display block truncate text-[22px] hover:underline">
                          {d.name}
                        </Link>
                        <p className="num mt-1 text-[12px] text-ink-muted">
                          <span className="font-bold text-[oklch(0.52_0.21_29)]">{d.foodCostPct === null ? '—' : formatPercent(d.foodCostPct)}</span> of{' '}
                          {formatPercent(d.targetPct, 0)} · <span className="line-through">{d.priceCents === null ? '—' : formatMoney(d.priceCents, currency)}</span> →{' '}
                          <span className="font-bold text-ink">{d.suggestedPriceCents === null ? '—' : formatMoney(d.suggestedPriceCents, currency)}</span>
                        </p>
                      </div>
                      {canPrice && d.suggestedPriceCents !== null && (
                        <Button
                          size="sm"
                          className="h-8 shrink-0 rounded-sm bg-ink px-3 text-[12px] text-paper hover:bg-ink/85"
                          aria-label={`Set ${d.name} to ${formatMoney(d.suggestedPriceCents, currency)}`}
                          title="Use the suggested price"
                          disabled={reprice.isPending}
                          onClick={() => reprice.mutate({ recipeId: d.id, menuPriceCents: d.suggestedPriceCents! })}
                        >
                          {pending ? <Loader2 className="animate-spin" /> : done ? <Check /> : <Wand2 />}
                          Reprice
                        </Button>
                      )}
                    </div>
                  </Ticket>
                </li>
              )
            })}
          </ul>
        </div>
      )}
    </Panel>
  )
}

/** Whole-percent ticks around the values, e.g. 27%..31%. */
function percentAxis(values: number[]) {
  const lo = Math.floor(Math.min(...values) * 100 - 0.5)
  const hi = Math.ceil(Math.max(...values) * 100 + 0.5)
  const step = hi - lo > 8 ? 2 : 1
  const ticks: number[] = []
  for (let p = lo; p <= hi; p += step) ticks.push(p / 100)
  return { lo: lo / 100, hi: hi / 100, ticks }
}
