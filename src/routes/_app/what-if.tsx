import { keepPreviousData, useQuery, useSuspenseQuery } from '@tanstack/react-query'
import { createFileRoute, Link, useNavigate } from '@tanstack/react-router'
import { ArrowRight, Loader2, Plus, X } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { z } from 'zod'
import { DishImage } from '@/components/dish-image'
import { FoodCost, Money, OverTargetBadge } from '@/components/money'
import { Page, PageHeader, Panel, Stat } from '@/components/page'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectGroup, SelectItem, SelectLabel, SelectTrigger, SelectValue } from '@/components/ui/select'
import { formatMoney, formatPercent } from '@/core/money'
import type { Adjustment } from '@/core/what-if'
import { runWhatIfFn } from '@/functions/menu'
import { formatSignedPercent } from '@/lib/format'
import { whatIfOptionsQuery } from '@/lib/queries'
import { cn } from '@/lib/utils'

// The scenario lives in the URL (e.g. ?s=c:Beef:15,i:<id>:-5) so it can be shared or bookmarked.
const searchSchema = z.object({ s: z.string().optional() })

export const Route = createFileRoute('/_app/what-if')({
  validateSearch: searchSchema,
  loader: ({ context }) => context.queryClient.ensureQueryData(whatIfOptionsQuery),
  head: () => ({ meta: [{ title: 'What-if · Yield' }] }),
  component: WhatIf,
})

function decode(s: string | undefined): Adjustment[] {
  if (s === undefined) return [{ kind: 'category', category: 'Beef', pct: 15 }]
  return s
    .split(',')
    .filter(Boolean)
    .flatMap((part): Adjustment[] => {
      const [k, target, pct] = part.split(':')
      const n = Number(pct)
      if (!target || !Number.isFinite(n)) return []
      return k === 'i' ? [{ kind: 'ingredient', ingredientId: target, pct: n }] : [{ kind: 'category', category: decodeURIComponent(target), pct: n }]
    })
}

function encode(list: Adjustment[]): string {
  return list.map((a) => (a.kind === 'ingredient' ? `i:${a.ingredientId}:${a.pct}` : `c:${encodeURIComponent(a.category)}:${a.pct}`)).join(',')
}

const PRESETS: { label: string; adjustments: Adjustment[] }[] = [
  { label: 'Beef +15%', adjustments: [{ kind: 'category', category: 'Beef', pct: 15 }] },
  { label: 'Dairy +10%', adjustments: [{ kind: 'category', category: 'Dairy', pct: 10 }] },
  { label: 'Seafood +20%', adjustments: [{ kind: 'category', category: 'Seafood', pct: 20 }] },
  { label: 'Everything +5%', adjustments: [] },
]

function WhatIf() {
  const { data: options } = useSuspenseQuery(whatIfOptionsQuery)
  const search = Route.useSearch()
  const navigate = useNavigate({ from: Route.fullPath })
  const adjustments = useMemo(() => decode(search.s), [search.s])
  const setAdjustments = (list: Adjustment[]) => navigate({ search: { s: encode(list) }, replace: true })
  const currency = options.settings.currency

  // Wait for typing to settle before asking the server.
  const [debounced, setDebounced] = useState(adjustments)
  useEffect(() => {
    const t = setTimeout(() => setDebounced(adjustments), 250)
    return () => clearTimeout(t)
  }, [adjustments])

  const valid = debounced.filter((a) => Number.isFinite(a.pct) && a.pct >= -90 && a.pct <= 500)
  const result = useQuery({
    queryKey: ['what-if', valid],
    queryFn: () => runWhatIfFn({ data: { adjustments: valid } }),
    placeholderData: keepPreviousData,
  })
  const impacts = result.data?.impacts ?? []
  const changed = impacts.filter((d) => Math.abs(d.costAfter - d.costBefore) >= 0.5)
  const newlyOver = impacts.filter((d) => d.newlyOverTarget)
  const priced = impacts.filter((d) => d.priceCents)
  const avg = (key: 'foodCostBefore' | 'foodCostAfter') => (priced.length ? priced.reduce((s, d) => s + (d[key] ?? 0), 0) / priced.length : null)
  const sorted = [...impacts].sort(
    (a, b) => Number(b.newlyOverTarget) - Number(a.newlyOverTarget) || b.costAfter - b.costBefore - (a.costAfter - a.costBefore),
  )

  const presetAll = (pct: number): Adjustment[] => options.categories.map((category) => ({ kind: 'category', category, pct }))

  return (
    <Page wide>
      <PageHeader
        title="What-if"
        description="Try a price change before it reaches your invoices. Nothing is saved; your real prices stay as they are."
      />

      <Panel title="Scenario" description="Change prices by category or by single ingredient. Changes stack.">
        <div className="flex flex-wrap gap-1.5 border-b px-5 py-3">
          <span className="mr-1 self-center text-[13px] text-muted-foreground">Try:</span>
          {PRESETS.map((p) => (
            <button
              key={p.label}
              type="button"
              onClick={() => setAdjustments(p.label === 'Everything +5%' ? presetAll(5) : p.adjustments)}
              className="rounded-full border bg-card px-3 py-1 text-[13px] hover:border-brand/40 hover:text-brand"
            >
              {p.label}
            </button>
          ))}
        </div>
        <ul className="divide-y">
          {adjustments.map((a, i) => (
            <li key={i} className="flex flex-wrap items-center gap-2 px-5 py-2.5">
              <Select
                value={a.kind === 'category' ? `c:${a.category}` : `i:${a.ingredientId}`}
                onValueChange={(v) => {
                  const [k, ...rest] = v.split(':')
                  const target = rest.join(':')
                  const next = [...adjustments]
                  next[i] = k === 'c' ? { kind: 'category', category: target, pct: a.pct } : { kind: 'ingredient', ingredientId: target, pct: a.pct }
                  setAdjustments(next)
                }}
              >
                <SelectTrigger size="sm" className="w-64" aria-label="What changes">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectGroup>
                    <SelectLabel>Categories</SelectLabel>
                    {options.categories.map((c) => (
                      <SelectItem key={c} value={`c:${c}`}>
                        All {c.toLowerCase()}
                      </SelectItem>
                    ))}
                  </SelectGroup>
                  <SelectGroup>
                    <SelectLabel>Ingredients</SelectLabel>
                    {options.ingredients.map((ing) => (
                      <SelectItem key={ing.id} value={`i:${ing.id}`}>
                        {ing.name}
                      </SelectItem>
                    ))}
                  </SelectGroup>
                </SelectContent>
              </Select>
              <div className="relative w-28">
                <Input
                  aria-label="Change in percent"
                  inputMode="decimal"
                  className="num h-8 pr-7 text-right"
                  value={String(a.pct)}
                  onChange={(e) => {
                    const n = Number(e.target.value.replace(/[^\d.-]/g, ''))
                    const next = [...adjustments]
                    next[i] = { ...a, pct: Number.isFinite(n) ? n : 0 }
                    setAdjustments(next)
                  }}
                />
                <span className="pointer-events-none absolute top-1/2 right-2.5 -translate-y-1/2 text-[13px] text-muted-foreground">%</span>
              </div>
              <span className="text-[13px] text-muted-foreground">{a.pct >= 0 ? 'more expensive' : 'cheaper'}</span>
              <Button
                variant="ghost"
                size="icon"
                className="ml-auto size-8 text-muted-foreground"
                aria-label="Remove change"
                onClick={() => setAdjustments(adjustments.filter((_, j) => j !== i))}
              >
                <X />
              </Button>
            </li>
          ))}
        </ul>
        <div className="flex items-center gap-3 border-t px-5 py-3">
          <Button variant="outline" size="sm" onClick={() => setAdjustments([...adjustments, { kind: 'category', category: options.categories[0] ?? 'Produce', pct: 10 }])}>
            <Plus /> Add a change
          </Button>
          {result.isFetching && <Loader2 className="size-4 animate-spin text-muted-foreground" />}
        </div>
      </Panel>

      <div className="my-6 grid gap-3 sm:grid-cols-3">
        <Stat
          label="Pushed over target"
          value={newlyOver.length}
          tone={newlyOver.length ? 'warning' : undefined}
          sub={newlyOver.length ? newlyOver.map((d) => d.name).slice(0, 3).join(', ') : 'No dish crosses its target'}
        />
        <Stat
          label="Average food cost"
          value={
            <span className="flex items-baseline gap-2">
              <span className="text-muted-foreground">{avg('foodCostBefore') === null ? '—' : formatPercent(avg('foodCostBefore')!)}</span>
              <ArrowRight className="size-4 self-center text-muted-foreground" />
              {avg('foodCostAfter') === null ? '—' : formatPercent(avg('foodCostAfter')!)}
            </span>
          }
          sub="Across dishes on the menu"
        />
        <Stat label="Dishes affected" value={`${changed.length} of ${impacts.length}`} sub="Cost per plate changes by at least half a cent" />
      </div>

      <Panel title="Every dish, before and after">
        <div className="overflow-x-auto">
          <table className="w-full text-[13.5px]">
            <thead>
              <tr className="border-b text-left text-xs text-muted-foreground">
                <th className="py-2.5 pl-5 font-medium">Dish</th>
                <th className="py-2.5 text-right font-medium">Cost per plate</th>
                <th className="py-2.5 text-right font-medium">Change</th>
                <th className="py-2.5 text-right font-medium">Food cost</th>
                <th className="py-2.5 text-right font-medium">Margin</th>
                <th className="py-2.5 pl-6 font-medium">Status</th>
                <th className="py-2.5 pr-5 text-right font-medium">Price to stay on target</th>
              </tr>
            </thead>
            <tbody>
              {sorted.map((d) => {
                const change = d.costBefore > 0 ? d.costAfter / d.costBefore - 1 : 0
                const moved = Math.abs(d.costAfter - d.costBefore) >= 0.5
                return (
                  <tr key={d.recipeId} className={cn('border-b last:border-0', !moved && 'text-muted-foreground')}>
                    <td className="py-2.5 pl-5">
                      <Link to="/recipes/$id" params={{ id: d.recipeId }} className="flex items-center gap-3 hover:underline">
                        <DishImage image={d.image} name={d.name} className="size-8 shrink-0 rounded" />
                        <span className="font-medium">{d.name}</span>
                      </Link>
                    </td>
                    <td className="num py-2.5 text-right whitespace-nowrap">
                      {moved ? (
                        <>
                          <span className="text-muted-foreground">{formatMoney(d.costBefore, currency)} → </span>
                          {formatMoney(d.costAfter, currency)}
                        </>
                      ) : (
                        formatMoney(d.costAfter, currency)
                      )}
                    </td>
                    <td className={cn('num py-2.5 text-right', moved && change > 0 && 'text-destructive', moved && change < 0 && 'text-money')}>
                      {moved ? formatSignedPercent(change) : '—'}
                    </td>
                    <td className="py-2.5 text-right whitespace-nowrap">
                      {moved && d.foodCostBefore !== null && <span className="num text-muted-foreground">{formatPercent(d.foodCostBefore)} → </span>}
                      <FoodCost pct={d.foodCostAfter} target={d.targetPct} />
                    </td>
                    <td className="py-2.5 text-right">
                      <Money cents={d.marginAfter} currency={currency} tone={moved ? 'money' : undefined} />
                    </td>
                    <td className="py-2.5 pl-6">
                      {d.newlyOverTarget ? (
                        <span className="inline-flex items-center rounded-full bg-destructive-soft px-2 py-0.5 text-[11.5px] font-medium text-destructive">Pushed over target</span>
                      ) : d.overTargetAfter ? (
                        <OverTargetBadge />
                      ) : (
                        <span className="text-[12.5px] text-muted-foreground">On target</span>
                      )}
                    </td>
                    <td className="py-2.5 pr-5 text-right">
                      {d.overTargetAfter ? (
                        <Money cents={d.suggestedPriceAfter} currency={currency} className="font-medium text-money" />
                      ) : (
                        <span className="text-muted-foreground">—</span>
                      )}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      </Panel>
    </Page>
  )
}
