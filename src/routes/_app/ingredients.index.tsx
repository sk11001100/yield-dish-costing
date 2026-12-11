import { useSuspenseQuery } from '@tanstack/react-query'
import { createFileRoute, Link, useNavigate } from '@tanstack/react-router'
import { createColumnHelper, getCoreRowModel, getFilteredRowModel, getSortedRowModel, useReactTable, type SortingState } from '@tanstack/react-table'
import { Download, Plus, Search } from 'lucide-react'
import { useMemo, useState } from 'react'
import { z } from 'zod'
import { AllergenChips } from '@/components/allergens'
import { DataTable } from '@/components/data-table'
import { EmptyState, Page, PageHeader, Panel } from '@/components/page'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { can } from '@/core/permissions'
import type { IngredientListItem } from '@/functions/ingredients'
import { formatBaseCost, formatMoney, formatPack, formatSignedPercent } from '@/lib/format'
import { ingredientsQuery } from '@/lib/queries'
import { cn } from '@/lib/utils'

const searchSchema = z.object({
  q: z.string().optional(),
  category: z.string().optional(),
  supplier: z.string().optional(),
})

export const Route = createFileRoute('/_app/ingredients/')({
  validateSearch: searchSchema,
  loader: ({ context }) => context.queryClient.ensureQueryData(ingredientsQuery),
  head: () => ({ meta: [{ title: 'Ingredients · Yield' }] }),
  component: Ingredients,
})

const col = createColumnHelper<IngredientListItem>()

function Ingredients() {
  const { viewer } = Route.useRouteContext()
  const { data } = useSuspenseQuery(ingredientsQuery)
  const search = Route.useSearch()
  const navigate = useNavigate({ from: Route.fullPath })
  const [sorting, setSorting] = useState<SortingState>([{ id: 'name', desc: false }])
  const currency = viewer.settings.currency

  const setSearch = (patch: Partial<z.infer<typeof searchSchema>>) =>
    navigate({ search: (prev) => ({ ...prev, ...patch }), replace: true })

  const filtered = useMemo(() => {
    const q = (search.q ?? '').trim().toLowerCase()
    return data.items.filter(
      (i) =>
        (!search.category || i.category === search.category) &&
        (!search.supplier || i.supplierId === search.supplier) &&
        (!q || i.name.toLowerCase().includes(q) || (i.supplierSku ?? '').toLowerCase().includes(q)),
    )
  }, [data.items, search])

  const columns = useMemo(
    () => [
      col.accessor('name', {
        header: 'Ingredient',
        cell: (c) => (
          <div className="min-w-[180px]">
            <Link to="/ingredients/$id" params={{ id: c.row.original.id }} className="font-medium hover:underline" onClick={(e) => e.stopPropagation()}>
              {c.getValue()}
            </Link>
            <div className="text-xs text-muted-foreground">{c.row.original.category}</div>
          </div>
        ),
      }),
      col.accessor('supplierName', {
        header: 'Supplier',
        cell: (c) => (
          <div className="whitespace-nowrap">
            <div>{c.getValue() ?? '—'}</div>
            {c.row.original.supplierSku && <div className="num text-xs text-muted-foreground">{c.row.original.supplierSku}</div>}
          </div>
        ),
      }),
      col.accessor('priceCents', {
        header: 'Pack price',
        meta: { align: 'right' },
        cell: (c) => (
          <div className="whitespace-nowrap">
            <div className="num">{formatMoney(c.getValue(), currency)}</div>
            <div className="text-xs text-muted-foreground">
              {formatPack(c.row.original.packCount, c.row.original.packSize, c.row.original.packUnit)}
              {c.row.original.packLabel ? ` ${c.row.original.packLabel.split(',')[0]}` : ''}
            </div>
          </div>
        ),
      }),
      col.accessor('usableCostPerBase', {
        header: 'Usable cost',
        meta: { align: 'right' },
        cell: (c) => (
          <div className="whitespace-nowrap">
            <div className="num">{formatBaseCost(c.getValue(), c.row.original.baseUnit, currency)}</div>
            {c.row.original.yieldPct < 100 && (
              <div className="num text-xs text-muted-foreground">{formatBaseCost(c.row.original.costPerBase, c.row.original.baseUnit, currency)} raw</div>
            )}
          </div>
        ),
      }),
      col.accessor('yieldPct', {
        header: 'Yield',
        meta: { align: 'right' },
        cell: (c) => <span className={cn('num', c.getValue() === 100 && 'text-muted-foreground')}>{c.getValue()}%</span>,
      }),
      col.accessor('change90d', {
        header: '90 days',
        meta: { align: 'right' },
        sortUndefined: 'last',
        cell: (c) => {
          const v = c.getValue()
          if (v === null || Math.abs(v) < 0.0005) return <span className="num text-muted-foreground">—</span>
          return <span className={cn('num', v > 0 ? 'text-destructive' : 'text-money')}>{formatSignedPercent(v)}</span>
        },
      }),
      col.accessor('allergens', {
        header: 'Allergens',
        enableSorting: false,
        cell: (c) => <AllergenChips allergens={c.getValue()} max={2} className="min-w-[120px]" />,
      }),
      col.accessor('usedIn', {
        header: 'Used in',
        meta: { align: 'right' },
        cell: (c) => <span className={cn('num', c.getValue() === 0 && 'text-muted-foreground')}>{c.getValue()}</span>,
      }),
    ],
    [currency],
  )

  const table = useReactTable({
    data: filtered,
    columns,
    state: { sorting },
    onSortingChange: setSorting,
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
    getFilteredRowModel: getFilteredRowModel(),
    getRowId: (r) => r.id,
  })

  const canEdit = can(viewer.role, 'editIngredients')

  return (
    <Page wide>
      <PageHeader
        title="Ingredients"
        description="What you buy, how it’s packed, and what a usable gram, millilitre or piece really costs after trimming."
        actions={
          <>
            <Button asChild variant="outline" size="sm">
              <a href="/api/export/ingredients" download>
                <Download /> Export CSV
              </a>
            </Button>
            {canEdit && (
              <Button asChild size="sm">
                <Link to="/ingredients/$id" params={{ id: 'new' }}>
                  <Plus /> New ingredient
                </Link>
              </Button>
            )}
          </>
        }
      />

      <Panel>
        <div className="flex flex-col gap-2 border-b px-5 py-3 sm:flex-row sm:items-center">
          <div className="relative flex-1 sm:max-w-xs">
            <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={search.q ?? ''}
              onChange={(e) => setSearch({ q: e.target.value || undefined })}
              placeholder="Search name or item code"
              aria-label="Search ingredients"
              className="h-8 pl-8"
            />
          </div>
          <Select value={search.category ?? 'all'} onValueChange={(v) => setSearch({ category: v === 'all' ? undefined : v })}>
            <SelectTrigger size="sm" className="sm:w-44" aria-label="Category">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All categories</SelectItem>
              {data.categories.map((c) => (
                <SelectItem key={c} value={c}>
                  {c}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Select value={search.supplier ?? 'all'} onValueChange={(v) => setSearch({ supplier: v === 'all' ? undefined : v })}>
            <SelectTrigger size="sm" className="sm:w-52" aria-label="Supplier">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All suppliers</SelectItem>
              {data.suppliers.map((s) => (
                <SelectItem key={s.id} value={s.id}>
                  {s.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <span className="text-[13px] text-muted-foreground sm:ml-auto">
            {filtered.length === data.items.length ? `${data.items.length} ingredients` : `${filtered.length} of ${data.items.length}`}
          </span>
        </div>
        <DataTable
          table={table}
          onRowClick={(row) => navigate({ to: '/ingredients/$id', params: { id: row.id } })}
          empty={<EmptyState title="No ingredients match">Try a different search or clear the filters.</EmptyState>}
        />
      </Panel>
    </Page>
  )
}
