import { useMutation, useQueryClient, useSuspenseQuery } from '@tanstack/react-query'
import { createFileRoute, Link } from '@tanstack/react-router'
import { createColumnHelper, getCoreRowModel, getSortedRowModel, useReactTable, type SortingState } from '@tanstack/react-table'
import { Download, Wand2 } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { toast } from 'sonner'
import { DataTable } from '@/components/data-table'
import { DishImage } from '@/components/dish-image'
import { FoodCost, FoodCostBar, Money, OverTargetBadge } from '@/components/money'
import { Page, PageHeader, Panel, Stat } from '@/components/page'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { centsToDecimal, formatMoney, formatPercent, parseMoney, type Currency } from '@/core/money'
import { checkPrice } from '@/core/pricing'
import { getMenuPricingFn, updateMenuPriceFn, type MenuDish } from '@/functions/menu'
import { toastError } from '@/lib/errors'
import { formatPeriod, formatPoints } from '@/lib/format'
import { menuPricingQuery } from '@/lib/queries'
import { cn } from '@/lib/utils'

export const Route = createFileRoute('/_app/menu')({
  loader: ({ context }) => context.queryClient.ensureQueryData(menuPricingQuery),
  head: () => ({ meta: [{ title: 'Menu pricing · Yield' }] }),
  component: MenuPricing,
})

type MenuData = Awaited<ReturnType<typeof getMenuPricingFn>>

const col = createColumnHelper<MenuDish>()

/** Optimistic price change: recompute the row with the same pricing rules the server uses. */
function usePriceMutation() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (v: { recipeId: string; menuPriceCents: number | null }) => updateMenuPriceFn({ data: v }),
    onMutate: async (v) => {
      await queryClient.cancelQueries({ queryKey: menuPricingQuery.queryKey })
      const previous = queryClient.getQueryData<MenuData>(menuPricingQuery.queryKey)
      if (previous) {
        queryClient.setQueryData<MenuData>(menuPricingQuery.queryKey, {
          ...previous,
          dishes: previous.dishes.map((d) => {
            if (d.id !== v.recipeId) return d
            const c = checkPrice(d.costCents, v.menuPriceCents, d.targetPct, previous.settings.priceStepCents)
            return { ...d, priceCents: c.priceCents, foodCostPct: c.foodCostPct, marginCents: c.marginCents, overTarget: c.overTarget, gap: c.gap }
          }),
        })
      }
      return { previous }
    },
    onError: (err, _v, ctx) => {
      if (ctx?.previous) queryClient.setQueryData(menuPricingQuery.queryKey, ctx.previous)
      toastError(err)
    },
    onSuccess: () => toast.success('Price saved.'),
    onSettled: () => {
      for (const key of [['menu'], ['dashboard'], ['recipes'], ['engineering']]) void queryClient.invalidateQueries({ queryKey: key })
    },
  })
}

function PriceInput({ dish, currency, onSave, disabled }: { dish: MenuDish; currency: Currency; onSave: (cents: number | null) => void; disabled: boolean }) {
  const [text, setText] = useState(dish.priceCents === null ? '' : centsToDecimal(dish.priceCents))
  useEffect(() => setText(dish.priceCents === null ? '' : centsToDecimal(dish.priceCents)), [dish.priceCents])
  const commit = () => {
    const cents = text.trim() === '' ? null : parseMoney(text)
    if (text.trim() !== '' && (cents === null || cents < 0)) {
      toast.error('Enter a price like 24.00')
      setText(dish.priceCents === null ? '' : centsToDecimal(dish.priceCents))
      return
    }
    if (cents !== dish.priceCents) onSave(cents)
  }
  if (disabled) return <Money cents={dish.priceCents} currency={currency} />
  return (
    <div className="relative ml-auto w-24" onClick={(e) => e.stopPropagation()}>
      <span className="pointer-events-none absolute top-1/2 left-2 -translate-y-1/2 text-[13px] text-muted-foreground">$</span>
      <Input
        aria-label={`Menu price for ${dish.name}`}
        inputMode="decimal"
        value={text}
        onChange={(e) => setText(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === 'Enter') (e.target as HTMLInputElement).blur()
          if (e.key === 'Escape') setText(dish.priceCents === null ? '' : centsToDecimal(dish.priceCents))
        }}
        className="num h-8 pl-5 text-right"
      />
    </div>
  )
}

function MenuPricing() {
  const { data } = useSuspenseQuery(menuPricingQuery)
  const currency = data.settings.currency
  const price = usePriceMutation()
  const [sorting, setSorting] = useState<SortingState>([{ id: 'gap', desc: true }])
  const onMenu = data.dishes.filter((d) => d.onMenu)
  const over = onMenu.filter((d) => d.overTarget)
  const priced = onMenu.filter((d) => d.priceCents)
  const avgFoodCost = priced.length ? priced.reduce((s, d) => s + (d.foodCostPct ?? 0), 0) / priced.length : null
  const avgMargin = priced.length ? priced.reduce((s, d) => s + (d.marginCents ?? 0), 0) / priced.length : null

  const columns = useMemo(
    () => [
      col.accessor('name', {
        header: 'Dish',
        cell: (c) => (
          <Link to="/recipes/$id" params={{ id: c.row.original.id }} className="flex min-w-[220px] items-center gap-3" onClick={(e) => e.stopPropagation()}>
            <DishImage image={c.row.original.image} name={c.getValue()} className="size-10 shrink-0 rounded-md" />
            <span>
              <span className="block font-medium hover:underline">{c.getValue()}</span>
              <span className="block text-xs text-muted-foreground">
                {c.row.original.category}
                {!c.row.original.onMenu && ' · off the menu'}
              </span>
            </span>
          </Link>
        ),
      }),
      col.accessor('costCents', {
        header: 'Cost',
        meta: { align: 'right' },
        cell: (c) => <Money cents={c.getValue()} currency={currency} />,
      }),
      col.accessor('priceCents', {
        header: 'Price',
        meta: { align: 'right' },
        cell: (c) => (
          <PriceInput
            dish={c.row.original}
            currency={currency}
            disabled={!data.canEdit}
            onSave={(cents) => price.mutate({ recipeId: c.row.original.id, menuPriceCents: cents })}
          />
        ),
      }),
      col.accessor('foodCostPct', {
        header: 'Food cost',
        meta: { align: 'right', className: 'w-40' },
        sortUndefined: 'last',
        cell: (c) => (
          <div className="ml-auto w-32">
            <div className="flex items-baseline justify-between text-[13px]">
              <span className="num text-xs text-muted-foreground">of {formatPercent(c.row.original.targetPct, 0)}</span>
              <FoodCost pct={c.getValue()} target={c.row.original.targetPct} className="font-medium" />
            </div>
            <FoodCostBar pct={c.getValue()} target={c.row.original.targetPct} className="mt-1.5" />
          </div>
        ),
      }),
      col.accessor('marginCents', {
        header: 'Margin',
        meta: { align: 'right' },
        cell: (c) => <Money cents={c.getValue()} currency={currency} tone="money" />,
      }),
      col.accessor('gap', {
        header: 'Status',
        sortUndefined: 'last',
        cell: (c) =>
          c.row.original.priceCents === null ? (
            <span className="text-[13px] text-muted-foreground">No price</span>
          ) : c.row.original.overTarget ? (
            <OverTargetBadge gap={c.getValue()} />
          ) : (
            <span className="num text-[12.5px] text-muted-foreground">{formatPoints(c.getValue())}</span>
          ),
      }),
      col.accessor('suggestedPriceCents', {
        header: 'Suggested',
        meta: { align: 'right' },
        cell: (c) => {
          const d = c.row.original
          const s = c.getValue()
          if (s === null) return <span className="text-muted-foreground">—</span>
          const differs = s !== d.priceCents
          return (
            <div className="flex items-center justify-end gap-1.5">
              <Money cents={s} currency={currency} className={cn(d.overTarget && 'font-medium text-money')} />
              {data.canEdit && differs && d.overTarget && (
                <Tooltip>
                  <TooltipTrigger asChild>
                    <Button
                      variant="ghost"
                      size="icon"
                      className="size-7 text-muted-foreground hover:text-brand"
                      aria-label={`Use ${formatMoney(s, currency)} for ${d.name}`}
                      onClick={(e) => {
                        e.stopPropagation()
                        price.mutate({ recipeId: d.id, menuPriceCents: s })
                      }}
                    >
                      <Wand2 className="size-3.5" />
                    </Button>
                  </TooltipTrigger>
                  <TooltipContent>Use the suggested price</TooltipContent>
                </Tooltip>
              )}
            </div>
          )
        },
      }),
      col.accessor('sold', {
        header: 'Sold',
        meta: { align: 'right' },
        sortUndefined: 'last',
        cell: (c) => <span className="num text-muted-foreground">{c.getValue()?.toLocaleString('en-US') ?? '—'}</span>,
      }),
    ],
    [currency, data.canEdit, price],
  )

  const table = useReactTable({
    data: data.dishes,
    columns,
    state: { sorting },
    onSortingChange: setSorting,
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
    getRowId: (r) => r.id,
  })

  return (
    <Page wide>
      <PageHeader
        title="Menu pricing"
        description={`Every dish against its food-cost target. The suggested price hits the target, rounded up to ${formatMoney(data.settings.priceStepCents, currency)}.`}
        actions={
          <Button asChild variant="outline" size="sm">
            <a href="/api/export/menu" download>
              <Download /> Export Excel
            </a>
          </Button>
        }
      />
      <div className="mb-6 grid gap-3 sm:grid-cols-3">
        <Stat label="Average food cost" value={avgFoodCost === null ? '—' : formatPercent(avgFoodCost)} sub={`Default target ${formatPercent(data.settings.defaultTargetPct, 0)}`} />
        <Stat label="Average margin per plate" value={avgMargin === null ? '—' : formatMoney(avgMargin, currency)} tone="money" sub="Price minus food cost" />
        <Stat
          label="Below target margin"
          value={`${over.length} of ${onMenu.length}`}
          tone={over.length ? 'warning' : undefined}
          sub={over.length ? over.map((d) => d.name).slice(0, 2).join(', ') + (over.length > 2 ? '…' : '') : 'All dishes on target'}
        />
      </div>
      <Panel
        title="Dishes"
        description={data.period ? `Sold = portions in ${formatPeriod(data.period)}. Edit a price and press Enter; everything updates at once.` : undefined}
      >
        <DataTable table={table} rowClassName={(d) => (!d.onMenu ? 'opacity-60' : undefined)} />
      </Panel>
    </Page>
  )
}
