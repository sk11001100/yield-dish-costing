import { useMutation, useQueryClient, useSuspenseQuery } from '@tanstack/react-query'
import { createFileRoute, Link, useNavigate } from '@tanstack/react-router'
import { FileUp, Loader2 } from 'lucide-react'
import Papa from 'papaparse'
import { useRef, useState } from 'react'
import { CartesianGrid, LabelList, ReferenceArea, ReferenceLine, ResponsiveContainer, Scatter, ScatterChart, Tooltip, XAxis, YAxis } from 'recharts'
import { toast } from 'sonner'
import { z } from 'zod'
import { DishImage } from '@/components/dish-image'
import { Page, PageHeader, Panel } from '@/components/page'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { QUADRANTS, type Quadrant } from '@/core/menu-engineering'
import { formatMoney, formatPercent } from '@/core/money'
import { normalizeName } from '@/core/price-import'
import { saveSalesFn } from '@/functions/menu'
import { toastError } from '@/lib/errors'
import { formatPeriod } from '@/lib/format'
import { engineeringQuery } from '@/lib/queries'
import { cn } from '@/lib/utils'

const searchSchema = z.object({ period: z.string().regex(/^\d{4}-\d{2}$/).optional() })

export const Route = createFileRoute('/_app/engineering')({
  validateSearch: searchSchema,
  loaderDeps: ({ search }) => ({ period: search.period }),
  loader: ({ context, deps }) => context.queryClient.ensureQueryData(engineeringQuery(deps.period)),
  head: () => ({ meta: [{ title: 'Menu engineering · Yield' }] }),
  component: Engineering,
})

const ORDER: Quadrant[] = ['star', 'plowhorse', 'puzzle', 'dog']
const AXIS = { fontSize: 11.5, fill: 'var(--muted-foreground)', fontFamily: "'Geist Mono Variable', ui-monospace, monospace" }

function nextMonth(period: string | null): string {
  const d = period ? new Date(`${period}-01T00:00:00Z`) : new Date()
  d.setUTCMonth(d.getUTCMonth() + (period ? 1 : 0))
  return d.toISOString().slice(0, 7)
}

function Engineering() {
  const { period: searchPeriod } = Route.useSearch()
  const { data } = useSuspenseQuery(engineeringQuery(searchPeriod))
  const navigate = useNavigate({ from: Route.fullPath })
  const { analysis, currency } = data
  const items = analysis.items
  // Round axes: margin to $5 steps, sales share to 5% steps.
  const maxMargin = Math.ceil((Math.max(...items.map((i) => i.marginCents), analysis.averageMarginCents) * 1.08) / 500) * 500
  const maxMix = Math.ceil((Math.max(...items.map((i) => i.mixPct), analysis.popularityThreshold) * 1.08) / 0.05) * 0.05
  const yTicks = Array.from({ length: maxMargin / 500 + 1 }, (_, i) => i * 500)
  const xTicks = Array.from({ length: Math.round(maxMix / 0.05) + 1 }, (_, i) => i * 0.05)
  const labelSide = labelSides(items, maxMix, maxMargin)
  const periodOptions = [...new Set([...(data.canEdit ? [nextMonth(data.periods[0] ?? null)] : []), ...data.periods])]

  return (
    <Page wide>
      <PageHeader
        title="Menu engineering"
        description="Each dish by how often it sells and how much it earns per plate. Popular means at least 70% of an equal share of sales; profitable means at least the average margin."
        actions={
          <Select value={data.period ?? undefined} onValueChange={(v) => navigate({ search: { period: v } })}>
            <SelectTrigger size="sm" className="w-48" aria-label="Month">
              <SelectValue placeholder="Choose a month" />
            </SelectTrigger>
            <SelectContent>
              {periodOptions.map((p) => (
                <SelectItem key={p} value={p}>
                  {formatPeriod(p)}
                  {!data.periods.includes(p) ? ' (new)' : ''}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        }
      />

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
        <Panel
          className="xl:sticky xl:top-6 xl:self-start"
          title={data.period ? `Sales mix and margin, ${formatPeriod(data.period)}` : 'Sales mix and margin'}
          description={`${analysis.totalSold.toLocaleString('en-US')} plates sold · average margin ${formatMoney(analysis.averageMarginCents, currency)}`}
        >
          {analysis.totalSold === 0 ? (
            <p className="px-5 py-16 text-center text-[13px] text-muted-foreground">Add sales counts for this month to place the dishes.</p>
          ) : (
            <div className="h-[460px] px-2 pt-3 pb-2">
              <ResponsiveContainer width="100%" height="100%">
                <ScatterChart margin={{ top: 16, right: 28, bottom: 20, left: 8 }}>
                  <CartesianGrid stroke="var(--border)" />
                  <ReferenceArea x1={analysis.popularityThreshold} x2={maxMix} y1={analysis.averageMarginCents} y2={maxMargin} fill="var(--money-soft)" fillOpacity={0.7} />
                  <XAxis
                    type="number"
                    dataKey="mixPct"
                    domain={[0, maxMix]}
                    ticks={xTicks}
                    tick={AXIS}
                    tickLine={false}
                    tickFormatter={(v: number) => formatPercent(v, 0)}
                    label={{ value: 'Share of plates sold →', position: 'insideBottom', offset: -12, fontSize: 12, fill: 'var(--muted-foreground)' }}
                  />
                  <YAxis
                    type="number"
                    dataKey="marginCents"
                    domain={[0, maxMargin]}
                    ticks={yTicks}
                    tick={AXIS}
                    tickLine={false}
                    width={60}
                    tickFormatter={(v: number) => formatMoney(v, currency).replace(/\.00$/, '')}
                    label={{ value: 'Margin per plate →', angle: -90, position: 'insideLeft', offset: 4, fontSize: 12, fill: 'var(--muted-foreground)', style: { textAnchor: 'middle' } }}
                  />
                  <ReferenceLine x={analysis.popularityThreshold} stroke="var(--foreground)" strokeOpacity={0.35} strokeDasharray="4 4" />
                  <ReferenceLine y={analysis.averageMarginCents} stroke="var(--foreground)" strokeOpacity={0.35} strokeDasharray="4 4" />
                  <Tooltip
                    cursor={false}
                    content={({ active, payload }) => {
                      const p = payload?.[0]?.payload as (typeof items)[number] | undefined
                      if (!active || !p) return null
                      return (
                        <div className="rounded-md border bg-popover px-3 py-2 text-xs shadow-md">
                          <div className="font-medium text-foreground">{p.name}</div>
                          <div className="mt-1 grid grid-cols-[auto_auto] gap-x-3 text-muted-foreground">
                            <span>Sold</span>
                            <span className="num text-right text-foreground">{p.sold.toLocaleString('en-US')} ({formatPercent(p.mixPct)})</span>
                            <span>Margin</span>
                            <span className="num text-right text-foreground">{formatMoney(p.marginCents, currency)}</span>
                            <span>Quadrant</span>
                            <span className="text-right text-foreground">{QUADRANTS[p.quadrant].label}</span>
                          </div>
                        </div>
                      )
                    }}
                  />
                  <Scatter data={items} fill="var(--chart-1)" stroke="var(--card)" strokeWidth={2} isAnimationActive={false} shape="circle">
                    <LabelList
                      dataKey="id"
                      content={(props) => {
                        const { x, y, width, value } = props as { x: number; y: number; width: number; value: string }
                        const item = items.find((i) => i.id === value)
                        if (!item) return null
                        const side = labelSide.get(item.id) ?? 'right'
                        const cx = x + width / 2
                        const cy = y + width / 2
                        return (
                          <text
                            x={side === 'left' ? cx - 9 : side === 'right' ? cx + 9 : cx}
                            y={side === 'below' ? cy + 15 : cy}
                            dy="0.35em"
                            textAnchor={side === 'left' ? 'end' : side === 'right' ? 'start' : 'middle'}
                            fontSize={11.5}
                            fill="var(--foreground)"
                          >
                            {item.name}
                          </text>
                        )
                      }}
                    />
                  </Scatter>
                </ScatterChart>
              </ResponsiveContainer>
            </div>
          )}
          <div className="grid grid-cols-2 border-t text-[12px] text-muted-foreground sm:grid-cols-4">
            {ORDER.map((q) => (
              <div key={q} className="border-r px-4 py-2 last:border-r-0">
                <span className="font-medium text-foreground">{QUADRANTS[q].label}</span>{' '}
                {q === 'star' ? 'top right' : q === 'plowhorse' ? 'bottom right' : q === 'puzzle' ? 'top left' : 'bottom left'}
              </div>
            ))}
          </div>
        </Panel>

        <div className="grid content-start gap-4 sm:grid-cols-2 xl:grid-cols-1">
          {ORDER.map((q) => {
            const list = items.filter((i) => i.quadrant === q).sort((a, b) => b.totalMarginCents - a.totalMarginCents)
            return (
              <Panel key={q} className={cn(q === 'star' && 'border-money/25')}>
                <div className="px-5 pt-4 pb-3">
                  <div className="flex items-baseline justify-between">
                    <h3 className="text-[14px] font-semibold">
                      {QUADRANTS[q].label}s <span className="num font-normal text-muted-foreground">{list.length}</span>
                    </h3>
                  </div>
                  <p className="mt-0.5 text-[12.5px] text-muted-foreground">{QUADRANTS[q].advice}</p>
                </div>
                {list.length > 0 && (
                  <ul className="divide-y border-t">
                    {list.map((i) => (
                      <li key={i.id}>
                        <Link to="/recipes/$id" params={{ id: i.id }} className="flex items-center gap-3 px-5 py-2 text-[13px] hover:bg-muted/50">
                          <DishImage image={i.image} name={i.name} className="size-7 shrink-0 rounded" />
                          <span className="min-w-0 flex-1 truncate">{i.name}</span>
                          <span className="num text-muted-foreground">{i.sold.toLocaleString('en-US')} sold</span>
                          <span className="num w-16 text-right text-money">{formatMoney(i.marginCents, currency)}</span>
                        </Link>
                      </li>
                    ))}
                  </ul>
                )}
              </Panel>
            )
          })}
        </div>
      </div>

      {data.period && <SalesEditor key={data.period} period={data.period} dishes={data.allDishes} canEdit={data.canEdit} />}
    </Page>
  )
}

function SalesEditor({
  period,
  dishes,
  canEdit,
}: {
  period: string
  dishes: { id: string; name: string; sold: number }[]
  canEdit: boolean
}) {
  const queryClient = useQueryClient()
  const [counts, setCounts] = useState<Record<string, string>>(() => Object.fromEntries(dishes.map((d) => [d.id, String(d.sold)])))
  const fileRef = useRef<HTMLInputElement>(null)
  const dirty = dishes.some((d) => (counts[d.id] ?? '') !== String(d.sold))

  const save = useMutation({
    mutationFn: (rows: { recipeId: string; sold: number }[]) => saveSalesFn({ data: { period, counts: rows } }),
    onSuccess: async ({ saved }) => {
      toast.success(`Saved sales for ${saved} dishes.`)
      await queryClient.invalidateQueries({ queryKey: ['engineering'] })
      await queryClient.invalidateQueries({ queryKey: ['dashboard'] })
      await queryClient.invalidateQueries({ queryKey: ['menu'] })
    },
    onError: toastError,
  })

  function submit() {
    const rows = dishes.map((d) => ({ recipeId: d.id, sold: Number.parseInt(counts[d.id] || '0', 10) }))
    if (rows.some((r) => !Number.isFinite(r.sold) || r.sold < 0)) {
      toast.error('Sales must be whole numbers.')
      return
    }
    save.mutate(rows)
  }

  // A sales export from the till: any CSV with a dish name column and a quantity column.
  function importCsv(file: File) {
    Papa.parse<Record<string, string>>(file, {
      header: true,
      skipEmptyLines: 'greedy',
      complete: (result) => {
        const fields = result.meta.fields ?? []
        const nameCol = fields.find((f) => /item|dish|name|product|description/i.test(f))
        const qtyCol = fields.find((f) => /qty|quantity|sold|count|units/i.test(f))
        if (!nameCol || !qtyCol) {
          toast.error('The file needs a dish name column and a quantity column.')
          return
        }
        const byName = new Map(dishes.map((d) => [normalizeName(d.name), d.id]))
        const next = { ...counts }
        let matched = 0
        const unmatched: string[] = []
        for (const row of result.data) {
          const id = byName.get(normalizeName(row[nameCol] ?? ''))
          const qty = Number.parseInt(String(row[qtyCol] ?? '').replace(/,/g, ''), 10)
          if (id && Number.isFinite(qty)) {
            next[id] = String(qty)
            matched++
          } else if (row[nameCol]) unmatched.push(row[nameCol])
        }
        setCounts(next)
        toast.success(`Read ${matched} dishes from ${file.name}. Check them and press Save.`, {
          description: unmatched.length ? `Not matched: ${unmatched.slice(0, 3).join(', ')}${unmatched.length > 3 ? '…' : ''}` : undefined,
        })
      },
    })
  }

  return (
    <Panel
      className="mt-6"
      title={`Plates sold in ${formatPeriod(period)}`}
      description={canEdit ? 'Type the counts from your till report, or import its CSV export.' : 'Counts from the till report.'}
      actions={
        canEdit && (
          <>
            <input ref={fileRef} type="file" accept=".csv,text/csv" className="hidden" onChange={(e) => e.target.files?.[0] && importCsv(e.target.files[0])} />
            <Button variant="outline" size="sm" onClick={() => fileRef.current?.click()}>
              <FileUp /> Import CSV
            </Button>
            <Button size="sm" onClick={submit} disabled={!dirty || save.isPending}>
              {save.isPending && <Loader2 className="animate-spin" />} Save sales
            </Button>
          </>
        )
      }
    >
      <div className="grid gap-x-8 gap-y-1 px-5 py-4 sm:grid-cols-2 lg:grid-cols-3">
        {dishes.map((d) => (
          <label key={d.id} className="flex items-center justify-between gap-3 border-b border-dashed py-1.5 text-[13px] last:border-0">
            <span className="truncate">{d.name}</span>
            {canEdit ? (
              <Input
                inputMode="numeric"
                className="num h-7 w-20 text-right"
                value={counts[d.id] ?? ''}
                onChange={(e) => setCounts((c) => ({ ...c, [d.id]: e.target.value.replace(/[^\d]/g, '') }))}
              />
            ) : (
              <span className="num">{d.sold.toLocaleString('en-US')}</span>
            )}
          </label>
        ))}
      </div>
    </Panel>
  )
}

/**
 * Puts each dot's name on its right. A dot with a close neighbour on its right (on about the same line) or near
 * the right edge puts it on the left; a dot with close neighbours on both sides puts it below.
 */
function labelSides(items: { id: string; mixPct: number; marginCents: number }[], maxMix: number, maxMargin: number) {
  const sides = new Map<string, 'left' | 'right' | 'below'>()
  const pts = items.map((i) => ({ id: i.id, x: i.mixPct / maxMix, y: i.marginCents / maxMargin }))
  const close = (p: (typeof pts)[number], q: (typeof pts)[number]) => q !== p && Math.abs(q.y - p.y) < 0.06 && Math.abs(q.x - p.x) < 0.3
  for (const p of pts) {
    const right = pts.some((q) => close(p, q) && q.x > p.x)
    const left = pts.some((q) => close(p, q) && q.x <= p.x)
    sides.set(p.id, right && left ? 'below' : right || p.x > 0.72 ? 'left' : 'right')
  }
  return sides
}
