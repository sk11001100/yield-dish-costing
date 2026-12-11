import { useSuspenseQuery } from '@tanstack/react-query'
import { createFileRoute, Link, useNavigate } from '@tanstack/react-router'
import { ChevronDown, Plus, Search, TriangleAlert } from 'lucide-react'
import { useMemo } from 'react'
import { z } from 'zod'
import { AllergenChips } from '@/components/allergens'
import { DishImage } from '@/components/dish-image'
import { FoodCost, Money } from '@/components/money'
import { EmptyState, Page, PageHeader, Panel } from '@/components/page'
import { Button } from '@/components/ui/button'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { Input } from '@/components/ui/input'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import type { Currency } from '@/core/money'
import { can } from '@/core/permissions'
import { UNITS } from '@/core/units'
import type { RecipeListItem } from '@/functions/recipes'
import { formatMoney, formatQty } from '@/lib/format'
import { recipesQuery } from '@/lib/queries'
import { cn } from '@/lib/utils'

const searchSchema = z.object({
  tab: z.enum(['dishes', 'batch']).optional(),
  q: z.string().optional(),
  category: z.string().optional(),
})

export const Route = createFileRoute('/_app/recipes/')({
  validateSearch: searchSchema,
  loader: ({ context }) => context.queryClient.ensureQueryData(recipesQuery),
  head: () => ({ meta: [{ title: 'Recipes · Yield' }] }),
  component: Recipes,
})

const COURSE_ORDER = ['Starters', 'Mains', 'Sides', 'Desserts']

function Recipes() {
  const { viewer } = Route.useRouteContext()
  const { data } = useSuspenseQuery(recipesQuery)
  const search = Route.useSearch()
  const navigate = useNavigate({ from: Route.fullPath })
  const tab = search.tab ?? 'dishes'
  const setSearch = (patch: Partial<z.infer<typeof searchSchema>>) => navigate({ search: (prev) => ({ ...prev, ...patch }), replace: true })

  const kind = tab === 'dishes' ? 'dish' : 'prep'
  const ofKind = data.items.filter((r) => r.kind === kind)
  const categories = [...new Set(ofKind.map((r) => r.category))].sort((a, b) => order(a) - order(b) || a.localeCompare(b))
  const q = (search.q ?? '').trim().toLowerCase()
  const visible = ofKind.filter((r) => (!search.category || r.category === search.category) && (!q || r.name.toLowerCase().includes(q)))
  const groups = useMemo(
    () => categories.map((c) => ({ category: c, items: visible.filter((r) => r.category === c) })).filter((g) => g.items.length > 0),
    [categories, visible],
  )
  const canEdit = can(viewer.role, 'editRecipes')
  const dishCount = data.items.filter((r) => r.kind === 'dish').length
  const prepCount = data.items.length - dishCount

  return (
    <Page wide>
      <PageHeader
        title="Recipes"
        description="Dishes on the menu, and the batch recipes (sauces, doughs, sides) they’re built from. Costs update whenever a price changes."
        actions={
          canEdit && (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button size="sm">
                  <Plus /> New recipe <ChevronDown className="opacity-70" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-60">
                <DropdownMenuItem asChild>
                  <Link to="/recipes/$id" params={{ id: 'new' }} search={{ kind: 'dish' }} className="flex-col items-start gap-0">
                    <span className="font-medium">Dish</span>
                    <span className="text-xs text-muted-foreground">Sold on the menu, costed per portion</span>
                  </Link>
                </DropdownMenuItem>
                <DropdownMenuItem asChild>
                  <Link to="/recipes/$id" params={{ id: 'new' }} search={{ kind: 'prep' }} className="flex-col items-start gap-0">
                    <span className="font-medium">Batch recipe</span>
                    <span className="text-xs text-muted-foreground">A sauce, dough or side used inside dishes</span>
                  </Link>
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          )
        }
      />

      <div className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-center">
        <Tabs value={tab} onValueChange={(v) => setSearch({ tab: v as 'dishes' | 'batch', category: undefined })}>
          <TabsList>
            <TabsTrigger value="dishes">
              Dishes <span className="num ml-1 text-muted-foreground">{dishCount}</span>
            </TabsTrigger>
            <TabsTrigger value="batch">
              Batch recipes <span className="num ml-1 text-muted-foreground">{prepCount}</span>
            </TabsTrigger>
          </TabsList>
        </Tabs>
        <div className="flex flex-wrap gap-1.5">
          {categories.length > 1 &&
            ['All', ...categories].map((c) => {
              const active = (c === 'All' && !search.category) || c === search.category
              return (
                <button
                  key={c}
                  type="button"
                  onClick={() => setSearch({ category: c === 'All' ? undefined : c })}
                  className={cn(
                    'rounded-full border px-3 py-1 text-[13px] transition-colors',
                    active ? 'border-foreground/80 bg-foreground text-background' : 'bg-card text-muted-foreground hover:text-foreground',
                  )}
                >
                  {c}
                </button>
              )
            })}
        </div>
        <div className="relative sm:ml-auto sm:w-64">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input value={search.q ?? ''} onChange={(e) => setSearch({ q: e.target.value || undefined })} placeholder="Search recipes" aria-label="Search recipes" className="h-8 pl-8" />
        </div>
      </div>

      {visible.length === 0 ? (
        <Panel>
          <EmptyState title="No recipes match">Try a different search or category.</EmptyState>
        </Panel>
      ) : tab === 'dishes' ? (
        <div className="grid gap-8">
          {groups.map((g) => (
            <section key={g.category}>
              <h2 className="mb-3 text-[13px] font-medium tracking-wide text-muted-foreground uppercase">{g.category}</h2>
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
                {g.items.map((r) => (
                  <DishCard key={r.id} recipe={r} currency={data.currency} showMoney={data.showMoney} />
                ))}
              </div>
            </section>
          ))}
        </div>
      ) : (
        <Panel bodyClassName="divide-y">
          <div className="hidden grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,1fr)_minmax(0,1.3fr)_90px] gap-4 px-5 py-2.5 text-xs font-medium text-muted-foreground md:grid">
            <span>Batch recipe</span>
            <span className="text-right">Batch makes</span>
            <span className="text-right">Cost</span>
            <span>Allergens</span>
            <span className="text-right">Used in</span>
          </div>
          {visible.map((r) => (
            <Link
              key={r.id}
              to="/recipes/$id"
              params={{ id: r.id }}
              className="grid grid-cols-2 gap-x-4 gap-y-1 px-5 py-3 text-[13.5px] hover:bg-muted/50 md:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,1fr)_minmax(0,1.3fr)_90px] md:items-center"
            >
              <span className="col-span-2 md:col-span-1">
                <span className="block font-medium">{r.name}</span>
                <span className="block text-xs text-muted-foreground">{r.category}</span>
              </span>
              <span className="num text-muted-foreground md:text-right">
                {formatQty(r.yieldQty)} {UNITS[r.yieldUnit].label}
              </span>
              <span className="text-right">
                <span className="num block">{formatMoney(r.totalCents, data.currency)}</span>
                <span className="num block text-xs text-muted-foreground">{perUnitLabel(r, data.currency)}</span>
              </span>
              <AllergenChips allergens={r.allergens} max={3} className="col-span-2 md:col-span-1" />
              <span className="num hidden text-right text-muted-foreground md:block">{r.usedByCount}</span>
            </Link>
          ))}
        </Panel>
      )}
    </Page>
  )
}

function order(category: string) {
  const i = COURSE_ORDER.indexOf(category)
  return i < 0 ? 99 : i
}

function perUnitLabel(r: RecipeListItem, currency: Currency) {
  const unit = r.yieldUnit
  const dim = UNITS[unit].dimension
  if (dim === 'mass') return `${formatMoney((r.totalCents / (r.yieldQty * UNITS[unit].factor)) * 1000, currency)} / kg`
  if (dim === 'volume') return `${formatMoney((r.totalCents / (r.yieldQty * UNITS[unit].factor)) * 1000, currency)} / L`
  return `${formatMoney(r.perYieldUnitCents, currency)} each`
}

function DishCard({ recipe: r, currency, showMoney }: { recipe: RecipeListItem; currency: Currency; showMoney: boolean }) {
  return (
    <Link
      to="/recipes/$id"
      params={{ id: r.id }}
      className="group overflow-hidden rounded-xl border bg-card shadow-[0_1px_2px_rgba(28,25,23,0.04)] transition-shadow hover:shadow-[0_6px_20px_-8px_rgba(28,25,23,0.18)]"
    >
      <div className="relative aspect-[4/3] overflow-hidden">
        <DishImage image={r.image} name={r.name} className="size-full transition-transform duration-500 group-hover:scale-[1.02]" sizes="(min-width: 1024px) 33vw, 100vw" />
        {r.overTarget && (
          // Solid tag: the table badge is translucent and gets lost on a photo.
          <span className="label absolute top-2.5 left-2.5 rounded-sm bg-[oklch(0.56_0.21_29)] px-2 py-1 text-white shadow-[0_2px_8px_oklch(0_0_0/0.35)]">
            Over target
          </span>
        )}
        {!r.onMenu && <span className="absolute top-2.5 right-2.5 rounded-full bg-card/90 px-2 py-0.5 text-[11.5px] text-muted-foreground">Off the menu</span>}
      </div>
      <div className="px-4 pt-3 pb-4">
        <div className="flex items-start justify-between gap-3">
          <h3 className="text-[14.5px] leading-snug font-semibold">{r.name}</h3>
          {showMoney && <Money cents={r.menuPriceCents} currency={currency} className="text-[14px] font-medium" />}
        </div>
        {r.description && <p className="mt-0.5 line-clamp-2 text-[12.5px] text-muted-foreground">{r.description}</p>}
        <dl className="mt-3 flex items-end justify-between gap-3 border-t pt-3 text-[12.5px]">
          <div>
            <dt className="text-muted-foreground">Cost per portion</dt>
            <dd className="num mt-0.5 text-[14px] font-medium">
              {formatMoney(r.perYieldUnitCents, currency)}
              {r.hasErrors && <TriangleAlert className="ml-1 inline size-3.5 text-destructive" aria-label="Some lines have no cost" />}
            </dd>
          </div>
          {showMoney && r.targetPct !== null && (
            <div className="text-right">
              <dt className="text-muted-foreground">Food cost</dt>
              <dd className="mt-0.5 text-[14px] font-medium">
                <FoodCost pct={r.foodCostPct} target={r.targetPct} />
              </dd>
            </div>
          )}
        </dl>
        <AllergenChips allergens={r.allergens} max={4} className="mt-3" />
      </div>
    </Link>
  )
}
