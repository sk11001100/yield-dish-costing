import { useForm, useStore } from '@tanstack/react-form'
import { useMutation, useQueryClient, useSuspenseQuery } from '@tanstack/react-query'
import { createFileRoute, Link, useNavigate } from '@tanstack/react-router'
import { ArrowLeft, Loader2, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { toast } from 'sonner'
import { TrendLine } from '@/components/charts'
import { Field } from '@/components/form'
import { EmptyState, Page, PageHeader, Panel } from '@/components/page'
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter,
  AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger,
} from '@/components/ui/alert-dialog'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { UnitSelect } from '@/components/unit-select'
import { Textarea } from '@/components/ui/textarea'
import { ALLERGENS, type Allergen } from '@/core/allergens'
import { ingredientCost } from '@/core/costing'
import { centsToDecimal, parseMoney, type Currency } from '@/core/money'
import { can } from '@/core/permissions'
import { ingredientSchema, type IngredientForm } from '@/core/schemas'
import { baseUnitOf, UNITS, type Unit } from '@/core/units'
import { deleteIngredientFn, saveIngredientFn, type IngredientDetail } from '@/functions/ingredients'
import { toastError } from '@/lib/errors'
import { formatBaseCost, formatDate, formatMoney, formatPack, formatQty, formatShortDate, formatUnitCost } from '@/lib/format'
import { COSTING_KEYS, ingredientOptionsQuery, ingredientQuery } from '@/lib/queries'

export const Route = createFileRoute('/_app/ingredients/$id')({
  loader: async ({ context, params }) => {
    if (params.id === 'new') return context.queryClient.ensureQueryData(ingredientOptionsQuery)
    return context.queryClient.ensureQueryData(ingredientQuery(params.id))
  },
  head: () => ({ meta: [{ title: 'Ingredient · Yield' }] }),
  component: IngredientPage,
})

function IngredientPage() {
  const { id } = Route.useParams()
  return id === 'new' ? <NewIngredient /> : <ExistingIngredient id={id} />
}

function NewIngredient() {
  const { viewer } = Route.useRouteContext()
  const { data } = useSuspenseQuery(ingredientOptionsQuery)
  return (
    <Page>
      <BackLink />
      <PageHeader title="New ingredient" description="Enter it the way your supplier sells it. Yield sorts out the cost per gram." />
      <div className="max-w-3xl">
        <IngredientEditor currency={viewer.settings.currency} suppliers={data.suppliers} categories={data.categories} canEdit={can(viewer.role, 'editIngredients')} />
      </div>
    </Page>
  )
}

function ExistingIngredient({ id }: { id: string }) {
  const { viewer } = Route.useRouteContext()
  const { data } = useSuspenseQuery(ingredientQuery(id))
  const ing = data.ingredient
  const currency = data.currency
  const canEdit = can(viewer.role, 'editIngredients')
  const supplier = data.suppliers.find((s) => s.id === ing.supplierId)

  return (
    <Page wide>
      <BackLink />
      <PageHeader
        title={ing.name}
        description={
          <>
            {ing.category}
            {supplier ? ` · ${supplier.name}` : ''}
            {ing.supplierSku ? <span className="num"> · {ing.supplierSku}</span> : ''}
          </>
        }
        actions={canEdit && <DeleteIngredient id={ing.id} name={ing.name} usedIn={data.usedIn.length} />}
      />

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
        <IngredientEditor key={ing.updatedAt.toString()} ingredient={data} currency={currency} suppliers={data.suppliers} categories={data.categories} canEdit={canEdit} />
        <div className="grid content-start gap-6">
          <PriceHistory data={data} />
          <UsedIn data={data} />
        </div>
      </div>
    </Page>
  )
}

function BackLink() {
  return (
    <Link to="/ingredients" className="mb-3 inline-flex items-center gap-1 text-[13px] text-muted-foreground hover:text-foreground">
      <ArrowLeft className="size-3.5" /> Ingredients
    </Link>
  )
}

interface Values {
  name: string
  category: string
  supplierId: string
  supplierSku: string
  price: string
  packCount: string
  packSize: string
  packUnit: Unit
  packLabel: string
  yieldPct: string
  density: string
  each: string
  allergens: Allergen[]
  notes: string
}

const num = (s: string) => (s.trim() === '' ? null : Number(s.replace(/,/g, '')))

/** Converts the text form into the shared schema's shape, collecting field errors. */
function toPayload(v: Values, id?: string): { payload?: IngredientForm; errors: Record<string, string> } {
  const errors: Record<string, string> = {}
  const priceCents = parseMoney(v.price)
  if (priceCents === null) errors.price = 'Enter the pack price, e.g. 18.40'
  const result = ingredientSchema.safeParse({
    id,
    name: v.name,
    category: v.category,
    supplierId: v.supplierId || null,
    supplierSku: v.supplierSku.trim() || null,
    priceCents: priceCents ?? 0,
    packCount: num(v.packCount) ?? Number.NaN,
    packSize: num(v.packSize) ?? Number.NaN,
    packUnit: v.packUnit,
    packLabel: v.packLabel.trim() || null,
    yieldPct: num(v.yieldPct) ?? Number.NaN,
    densityGPerMl: num(v.density),
    gramsPerEach: num(v.each),
    allergens: v.allergens,
    notes: v.notes.trim() || null,
  })
  if (!result.success) {
    const map: Record<string, string> = { densityGPerMl: 'density', gramsPerEach: 'each', priceCents: 'price' }
    for (const issue of result.error.issues) {
      const key = map[String(issue.path[0])] ?? String(issue.path[0])
      errors[key] ??= issue.code === 'invalid_type' ? 'Enter a number' : issue.message
    }
  }
  return Object.keys(errors).length ? { errors } : { payload: result.data!, errors }
}

function IngredientEditor({
  ingredient,
  currency,
  suppliers,
  categories,
  canEdit,
}: {
  ingredient?: IngredientDetail
  currency: Currency
  suppliers: { id: string; name: string }[]
  categories: string[]
  canEdit: boolean
}) {
  const queryClient = useQueryClient()
  const navigate = useNavigate()
  const ing = ingredient?.ingredient

  const save = useMutation({
    mutationFn: (payload: IngredientForm) => saveIngredientFn({ data: payload }),
    onSuccess: async ({ id }) => {
      await Promise.all(COSTING_KEYS.map((key) => queryClient.invalidateQueries({ queryKey: key })))
      toast.success(ing ? 'Saved. Every recipe using it is recalculated.' : 'Ingredient added.')
      if (!ing) await navigate({ to: '/ingredients/$id', params: { id } })
    },
    onError: toastError,
  })

  const form = useForm({
    defaultValues: {
      name: ing?.name ?? '',
      category: ing?.category ?? '',
      supplierId: ing?.supplierId ?? '',
      supplierSku: ing?.supplierSku ?? '',
      price: ing ? centsToDecimal(ing.priceCents) : '',
      packCount: ing ? formatQty(ing.packCount) : '1',
      packSize: ing ? formatQty(ing.packSize) : '',
      packUnit: (ing?.packUnit ?? 'lb') as Unit,
      packLabel: ing?.packLabel ?? '',
      yieldPct: ing ? formatQty(ing.yieldPct) : '100',
      density: ing?.densityGPerMl ? formatQty(ing.densityGPerMl) : '',
      each: ing?.gramsPerEach ? formatQty(ing.gramsPerEach) : '',
      allergens: ing?.allergens ?? [],
      notes: ing?.notes ?? '',
    } as Values,
    validators: {
      onSubmit: ({ value }) => {
        const { errors } = toPayload(value, ing?.id)
        return Object.keys(errors).length ? { fields: errors } : undefined
      },
    },
    onSubmit: async ({ value }) => {
      const { payload } = toPayload(value, ing?.id)
      if (payload) await save.mutateAsync(payload)
    },
  })

  const values = useStore(form.store, (s) => s.values)
  const preview = livePreview(values)
  const disabled = !canEdit

  return (
    <form
      noValidate
      onSubmit={(e) => {
        e.preventDefault()
        void form.handleSubmit()
      }}
    >
      <Panel title="Details" description={disabled ? 'You can view this ingredient. Your role can’t change it.' : undefined}>
        <fieldset disabled={disabled} className="grid gap-4 px-5 py-5 sm:grid-cols-2">
          <form.Field name="name">
            {(f) => (
              <Field label="Name" htmlFor="name" errors={f.state.meta.errors} className="sm:col-span-2">
                <Input id="name" value={f.state.value} onChange={(e) => f.handleChange(e.target.value)} onBlur={f.handleBlur} />
              </Field>
            )}
          </form.Field>
          <form.Field name="category">
            {(f) => (
              <Field label="Category" htmlFor="category" errors={f.state.meta.errors}>
                <Input id="category" list="ingredient-categories" value={f.state.value} onChange={(e) => f.handleChange(e.target.value)} onBlur={f.handleBlur} />
                <datalist id="ingredient-categories">
                  {categories.map((c) => (
                    <option key={c} value={c} />
                  ))}
                </datalist>
              </Field>
            )}
          </form.Field>
          <form.Field name="supplierId">
            {(f) => (
              <Field label="Supplier" htmlFor="supplier">
                <Select value={f.state.value || 'none'} onValueChange={(v) => f.handleChange(v === 'none' ? '' : v)} disabled={disabled}>
                  <SelectTrigger id="supplier" className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">No supplier</SelectItem>
                    {suppliers.map((s) => (
                      <SelectItem key={s.id} value={s.id}>
                        {s.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </Field>
            )}
          </form.Field>
          <form.Field name="supplierSku">
            {(f) => (
              <Field label="Supplier item code" htmlFor="sku" hint="Used to match supplier price lists.">
                <Input id="sku" className="num" value={f.state.value} onChange={(e) => f.handleChange(e.target.value)} />
              </Field>
            )}
          </form.Field>
          <form.Field name="packLabel">
            {(f) => (
              <Field label="Pack description" htmlFor="packLabel" hint="Optional, e.g. sack, case, wheel.">
                <Input id="packLabel" value={f.state.value} onChange={(e) => f.handleChange(e.target.value)} />
              </Field>
            )}
          </form.Field>
        </fieldset>

        <div className="border-t px-5 pt-4 pb-5">
          <h3 className="text-[13px] font-semibold">As purchased</h3>
          <p className="mt-0.5 text-[12.5px] text-muted-foreground">A 25 lb sack is 1 × 25 lb. A case of six 1-gallon jugs is 6 × 1 gal.</p>
          <fieldset disabled={disabled} className="mt-3 grid grid-cols-2 gap-4 sm:grid-cols-4">
            <form.Field name="price">
              {(f) => (
                <Field label={`Price (${currency})`} htmlFor="price" errors={f.state.meta.errors}>
                  <Input id="price" inputMode="decimal" className="num" value={f.state.value} onChange={(e) => f.handleChange(e.target.value)} onBlur={f.handleBlur} />
                </Field>
              )}
            </form.Field>
            <form.Field name="packCount">
              {(f) => (
                <Field label="Packs" htmlFor="packCount" errors={f.state.meta.errors}>
                  <Input id="packCount" inputMode="decimal" className="num" value={f.state.value} onChange={(e) => f.handleChange(e.target.value)} />
                </Field>
              )}
            </form.Field>
            <form.Field name="packSize">
              {(f) => (
                <Field label="Size each" htmlFor="packSize" errors={f.state.meta.errors}>
                  <Input id="packSize" inputMode="decimal" className="num" value={f.state.value} onChange={(e) => f.handleChange(e.target.value)} />
                </Field>
              )}
            </form.Field>
            <form.Field name="packUnit">
              {(f) => (
                <Field label="Unit" htmlFor="packUnit">
                  <UnitSelect id="packUnit" value={f.state.value} onChange={(u) => f.handleChange(u)} disabled={disabled} />
                </Field>
              )}
            </form.Field>
          </fieldset>
        </div>

        <div className="border-t px-5 pt-4 pb-5">
          <h3 className="text-[13px] font-semibold">Usable amount and conversions</h3>
          <fieldset disabled={disabled} className="mt-3 grid gap-4 sm:grid-cols-3">
            <form.Field name="yieldPct">
              {(f) => (
                <Field label="Yield %" htmlFor="yield" errors={f.state.meta.errors} hint="Usable share after trimming. Whole salmon is about 55%.">
                  <Input id="yield" inputMode="decimal" className="num" value={f.state.value} onChange={(e) => f.handleChange(e.target.value)} />
                </Field>
              )}
            </form.Field>
            <form.Field name="density">
              {(f) => (
                <Field label="Density (g per ml)" htmlFor="density" errors={f.state.meta.errors} hint="Lets recipes use cups and spoons for something bought by weight.">
                  <Input id="density" inputMode="decimal" className="num" placeholder="e.g. 0.91" value={f.state.value} onChange={(e) => f.handleChange(e.target.value)} />
                </Field>
              )}
            </form.Field>
            <form.Field name="each">
              {(f) => (
                <Field label="Weight per item (g)" htmlFor="each" errors={f.state.meta.errors} hint="Lets recipes count pieces, e.g. 1 egg is 50 g.">
                  <Input id="each" inputMode="decimal" className="num" placeholder="e.g. 50" value={f.state.value} onChange={(e) => f.handleChange(e.target.value)} />
                </Field>
              )}
            </form.Field>
          </fieldset>
        </div>

        <div className="mx-5 mb-5 grid grid-cols-2 gap-px overflow-hidden rounded-lg border bg-border text-[13px] sm:grid-cols-3">
          <div className="bg-money-soft/60 px-4 py-3">
            <div className="text-xs text-muted-foreground">Usable cost</div>
            <div className="num mt-0.5 text-[15px] font-medium text-money">{preview ? formatBaseCost(preview.usable, preview.base, currency) : '—'}</div>
          </div>
          <div className="bg-card px-4 py-3">
            <div className="text-xs text-muted-foreground">As purchased</div>
            <div className="num mt-0.5 text-[15px]">{preview ? formatBaseCost(preview.raw, preview.base, currency) : '—'}</div>
          </div>
          <div className="col-span-2 bg-card px-4 py-3 sm:col-span-1">
            <div className="text-xs text-muted-foreground">Per {preview?.base === 'ea' ? 'item' : preview?.base === 'ml' ? 'ml' : 'gram'}</div>
            <div className="num mt-0.5 text-[15px]">{preview ? `${formatUnitCost(preview.usable, currency)}` : '—'}</div>
          </div>
        </div>

        <div className="border-t px-5 pt-4 pb-5">
          <h3 className="text-[13px] font-semibold">Allergens</h3>
          <p className="mt-0.5 text-[12.5px] text-muted-foreground">The 14 major allergens. Dishes list every allergen their ingredients and batch recipes contain.</p>
          <form.Field name="allergens">
            {(f) => (
              <div className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2 sm:grid-cols-3">
                {ALLERGENS.map((a) => {
                  const checked = f.state.value.includes(a.code)
                  return (
                    <label key={a.code} className="flex items-center gap-2 text-[13px]">
                      <Checkbox
                        checked={checked}
                        disabled={disabled}
                        onCheckedChange={(on) =>
                          f.handleChange(on ? [...f.state.value, a.code] : f.state.value.filter((x) => x !== a.code))
                        }
                      />
                      {a.label}
                    </label>
                  )
                })}
              </div>
            )}
          </form.Field>
        </div>

        <div className="border-t px-5 pt-4 pb-5">
          <form.Field name="notes">
            {(f) => (
              <Field label="Notes" htmlFor="notes">
                <Textarea id="notes" rows={2} disabled={disabled} value={f.state.value} onChange={(e) => f.handleChange(e.target.value)} />
              </Field>
            )}
          </form.Field>
        </div>

        {canEdit && (
          <div className="flex items-center justify-end gap-2 border-t bg-muted/30 px-5 py-3">
            <form.Subscribe selector={(s) => [s.isSubmitting, s.isDirty] as const}>
              {([submitting, dirty]) => (
                <>
                  {dirty && ing && (
                    <Button type="button" variant="ghost" size="sm" onClick={() => form.reset()}>
                      Discard changes
                    </Button>
                  )}
                  <Button type="submit" size="sm" disabled={submitting || (!!ing && !dirty)}>
                    {submitting && <Loader2 className="animate-spin" />}
                    {ing ? 'Save changes' : 'Add ingredient'}
                  </Button>
                </>
              )}
            </form.Subscribe>
          </div>
        )}
      </Panel>
    </form>
  )
}

function livePreview(v: Values) {
  const priceCents = parseMoney(v.price)
  const packCount = num(v.packCount)
  const packSize = num(v.packSize)
  const yieldPct = num(v.yieldPct) ?? 100
  if (priceCents === null || !packCount || !packSize || !(packCount > 0) || !(packSize > 0)) return null
  const cost = ingredientCost({ purchase: { priceCents, packCount, packSize, packUnit: v.packUnit }, yieldPct })
  return { raw: cost.perBaseAsPurchased, usable: cost.perBaseUsable, base: baseUnitOf(v.packUnit) }
}

function PriceHistory({ data }: { data: IngredientDetail }) {
  const { ingredient: ing, history, currency } = data
  const base = ing.baseUnit
  const scale = base === 'ea' ? 1 : 1000
  const unitLabel = base === 'ea' ? 'each' : base === 'g' ? 'kg' : 'L'
  const points = [...history].reverse().map((h) => ({ x: new Date(h.effectiveAt).toISOString(), y: h.perBaseCents * scale }))
  // Carry the latest price to today so the step line reaches the present.
  if (points.length) points.push({ x: new Date().toISOString(), y: points.at(-1)!.y })

  return (
    <Panel title="Price history" description={`Cost per ${unitLabel} as purchased, from invoices and imports`}>
      {history.length === 0 ? (
        <EmptyState title="No price history yet" />
      ) : (
        <>
          <div className="px-3 pt-2 pb-1">
            <TrendLine
              data={points}
              step
              height={190}
              formatX={(x) => formatShortDate(x)}
              tooltipLabel={(x) => formatDate(x)}
              formatY={(v) => formatMoney(v, currency)}
            />
          </div>
          <div className="max-h-64 overflow-y-auto border-t">
            <table className="w-full text-[13px]">
              <thead className="sticky top-0 bg-card">
                <tr className="border-b text-left text-xs text-muted-foreground">
                  <th className="py-2 pl-5 font-medium">Date</th>
                  <th className="py-2 text-right font-medium">Price</th>
                  <th className="py-2 pl-3 font-medium">Pack</th>
                  <th className="py-2 text-right font-medium">Per {unitLabel}</th>
                  <th className="py-2 pr-5 pl-3 font-medium">Source</th>
                </tr>
              </thead>
              <tbody>
                {history.map((h) => (
                  <tr key={h.id} className="border-b last:border-0">
                    <td className="py-2 pl-5 whitespace-nowrap">{formatDate(h.effectiveAt)}</td>
                    <td className="num py-2 text-right">{formatMoney(h.priceCents, currency)}</td>
                    <td className="py-2 pl-3 whitespace-nowrap text-muted-foreground">{formatPack(h.packCount, h.packSize, h.packUnit)}</td>
                    <td className="num py-2 text-right">{formatMoney(h.perBaseCents * scale, currency)}</td>
                    <td className="py-2 pr-5 pl-3 text-muted-foreground capitalize">
                      {h.source === 'seed' ? 'Opening price' : h.source}
                      {h.byName ? <span className="normal-case"> · {h.byName.split(' ')[0]}</span> : null}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </Panel>
  )
}

function UsedIn({ data }: { data: IngredientDetail }) {
  const { usedIn, currency } = data
  return (
    <Panel title="Used in" description={usedIn.length ? `${usedIn.length} recipe line${usedIn.length === 1 ? '' : 's'}` : undefined} bodyClassName="divide-y">
      {usedIn.length === 0 ? (
        <EmptyState title="Not used in any recipe yet" />
      ) : (
        usedIn.map((u, i) => {
          const share = u.lineCostCents !== null && u.recipeCostCents > 0 ? u.lineCostCents / u.recipeCostCents : null
          return (
            <Link key={`${u.recipeId}-${i}`} to="/recipes/$id" params={{ id: u.recipeId }} className="flex items-center gap-3 px-5 py-2.5 hover:bg-muted/50">
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[13.5px] font-medium">{u.name}</span>
                <span className="block text-xs text-muted-foreground">
                  {u.kind === 'prep' ? 'Batch recipe' : 'Dish'} · <span className="num">{formatQty(u.qty)} {UNITS[u.unit].label}</span>
                  {u.kind === 'dish' && u.yieldQty !== 1 ? ` for ${formatQty(u.yieldQty)} portions` : ''}
                </span>
              </span>
              <span className="text-right">
                <span className="num block text-[13px]">{u.lineCostCents === null ? '—' : formatMoney(u.lineCostCents, currency)}</span>
                {share !== null && <span className="num block text-xs text-muted-foreground">{Math.round(share * 100)}% of cost</span>}
              </span>
            </Link>
          )
        })
      )}
    </Panel>
  )
}

function DeleteIngredient({ id, name, usedIn }: { id: string; name: string; usedIn: number }) {
  const queryClient = useQueryClient()
  const navigate = useNavigate()
  const [open, setOpen] = useState(false)
  const del = useMutation({
    mutationFn: () => deleteIngredientFn({ data: { id } }),
    onSuccess: async () => {
      queryClient.removeQueries({ queryKey: ['ingredients', id] })
      await Promise.all(COSTING_KEYS.map((key) => queryClient.invalidateQueries({ queryKey: key })))
      toast.success(`${name} deleted.`)
      await navigate({ to: '/ingredients' })
    },
    onError: toastError,
  })
  return (
    <AlertDialog open={open} onOpenChange={setOpen}>
      <AlertDialogTrigger asChild>
        <Button variant="outline" size="sm">
          <Trash2 /> Delete
        </Button>
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Delete {name}?</AlertDialogTitle>
          <AlertDialogDescription>
            {usedIn > 0
              ? `It’s used in ${usedIn} recipe line${usedIn === 1 ? '' : 's'}. Remove it from those recipes first.`
              : 'Its price history is deleted too. This can’t be undone.'}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Cancel</AlertDialogCancel>
          {usedIn === 0 && (
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={(e) => {
                e.preventDefault()
                del.mutate()
              }}
              disabled={del.isPending}
            >
              {del.isPending && <Loader2 className="animate-spin" />} Delete
            </AlertDialogAction>
          )}
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}

