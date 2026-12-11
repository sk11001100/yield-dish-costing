import { useForm, useStore } from '@tanstack/react-form'
import { useMutation, useQueryClient, useSuspenseQuery } from '@tanstack/react-query'
import { createFileRoute, Link, useBlocker, useNavigate } from '@tanstack/react-router'
import { ArrowLeft, Copy, CookingPot, FileDown, Loader2, Plus, Trash2, TriangleAlert, X } from 'lucide-react'
import { useMemo, useState, type ReactNode } from 'react'
import { toast } from 'sonner'
import { z } from 'zod'
import { AllergenChips } from '@/components/allergens'
import { DishImage } from '@/components/dish-image'
import { Barcode, Roll, Stamp, Ticket } from '@/components/fx'
import { Field } from '@/components/form'
import { LineSourcePicker, type SourceOption } from '@/components/line-source-picker'
import { Page, Panel } from '@/components/page'
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter,
  AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger,
} from '@/components/ui/alert-dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Switch } from '@/components/ui/switch'
import { Textarea } from '@/components/ui/textarea'
import { UnitSelect } from '@/components/unit-select'
import { costRecipe, makeContext, wouldCreateCycle, type RecipeCost, type RecipeInput } from '@/core/costing'
import { centsToDecimal, formatMoney, formatPercent, parseMoney, type Currency } from '@/core/money'
import { checkPrice } from '@/core/pricing'
import { recipeSchema, type RecipeForm } from '@/core/schemas'
import { BASE_UNIT, dimensionOf, UNITS, usableUnits, type Dimension, type Unit } from '@/core/units'
import { deleteRecipeFn, duplicateRecipeFn, saveRecipeFn, type RecipeEditorData } from '@/functions/recipes'
import { toastError } from '@/lib/errors'
import { formatPoints, formatQty } from '@/lib/format'
import { COSTING_KEYS, recipeEditorQuery } from '@/lib/queries'
import { cn } from '@/lib/utils'

const searchSchema = z.object({ kind: z.enum(['dish', 'prep']).optional() })

export const Route = createFileRoute('/_app/recipes/$id')({
  validateSearch: searchSchema,
  loaderDeps: ({ search }) => ({ kind: search.kind }),
  loader: ({ context, params, deps }) => context.queryClient.ensureQueryData(recipeEditorQuery(params.id, deps.kind)),
  head: () => ({ meta: [{ title: 'Recipe · Yield' }] }),
  component: RecipePage,
})

function RecipePage() {
  const { id } = Route.useParams()
  const { kind } = Route.useSearch()
  const { data } = useSuspenseQuery(recipeEditorQuery(id, kind))
  // Remount the editor when the saved version changes so the form starts from the server's copy.
  return <RecipeEditor key={`${id}:${data.recipe.updatedAt ?? 'new'}`} id={id} data={data} />
}

interface LineValues {
  key: string
  ingredientId: string | null
  subRecipeId: string | null
  qty: string
  unit: Unit
  note: string
}

interface Values {
  name: string
  kind: 'dish' | 'prep'
  category: string
  description: string
  method: string
  yieldQty: string
  yieldUnit: Unit
  density: string
  each: string
  price: string
  target: string
  onMenu: boolean
  lines: LineValues[]
}

const num = (s: string) => (s.trim() === '' ? null : Number(s.replace(/,/g, '')))
const newKey = () => Math.random().toString(36).slice(2, 10)
const NEW_ID = '__editing__'

/** The form as a string without the random line keys, for change detection. */
function comparable(v: Values): string {
  return JSON.stringify({ ...v, lines: v.lines.map(({ key: _key, ...rest }) => rest) })
}

function toPayload(v: Values, id: string | undefined): { payload?: RecipeForm; errors: Record<string, string> } {
  const errors: Record<string, string> = {}
  const priceCents = v.price.trim() ? parseMoney(v.price) : null
  if (v.price.trim() && priceCents === null) errors.price = 'Enter a price, e.g. 24.00'
  const targetNum = num(v.target)
  const result = recipeSchema.safeParse({
    id,
    name: v.name,
    kind: v.kind,
    category: v.category,
    description: v.description.trim() || null,
    method: v.method.trim() || null,
    yieldQty: num(v.yieldQty) ?? Number.NaN,
    yieldUnit: v.yieldUnit,
    densityGPerMl: num(v.density),
    gramsPerEach: num(v.each),
    menuPriceCents: priceCents,
    targetPct: targetNum === null ? null : targetNum / 100,
    onMenu: v.onMenu,
    lines: v.lines
      .filter((l) => l.ingredientId || l.subRecipeId)
      .map((l) => ({ ingredientId: l.ingredientId, subRecipeId: l.subRecipeId, qty: num(l.qty) ?? Number.NaN, unit: l.unit, note: l.note.trim() || null })),
  })
  if (!result.success) {
    for (const issue of result.error.issues) {
      const [first, index, field] = issue.path
      const key =
        first === 'lines' ? `lines[${String(index)}].${String(field ?? 'qty')}` : first === 'targetPct' ? 'target' : first === 'menuPriceCents' ? 'price' : String(first)
      errors[key] ??= issue.code === 'invalid_type' ? 'Enter a number' : first === 'targetPct' ? 'Target must be between 1 and 99%' : issue.message
    }
  }
  return Object.keys(errors).length ? { errors } : { payload: result.data!, errors }
}

/** The recipe as the costing code sees it, built from what is in the form right now. */
function liveRecipe(v: Values, id: string): RecipeInput {
  return {
    id,
    name: v.name || 'This recipe',
    yieldQty: num(v.yieldQty) ?? 0,
    yieldUnit: v.yieldUnit,
    densityGPerMl: num(v.density),
    gramsPerEach: num(v.each),
    lines: v.lines.flatMap((l): RecipeInput['lines'] => {
      const qty = num(l.qty) ?? 0
      if (l.ingredientId) return [{ kind: 'ingredient', ingredientId: l.ingredientId, qty, unit: l.unit }]
      if (l.subRecipeId) return [{ kind: 'recipe', recipeId: l.subRecipeId, qty, unit: l.unit }]
      return []
    }),
  }
}

function RecipeEditor({ id, data }: { id: string; data: RecipeEditorData }) {
  const queryClient = useQueryClient()
  const navigate = useNavigate()
  const r = data.recipe
  const isNew = id === 'new'
  const currency = data.settings.currency
  const disabled = !data.canEdit

  const ingredientsById = useMemo(() => new Map(data.ingredients.map((i) => [i.id, i])), [data.ingredients])
  const prepsById = useMemo(() => new Map(data.preps.map((p) => [p.id, p])), [data.preps])
  const allRecipes = useMemo(() => new Map(data.allRecipes.map((x) => [x.id, x])), [data.allRecipes])

  const save = useMutation({
    mutationFn: (payload: RecipeForm) => saveRecipeFn({ data: payload }),
    onSuccess: async ({ id: savedId }) => {
      await Promise.all([...COSTING_KEYS.map((key) => queryClient.invalidateQueries({ queryKey: key }))])
      toast.success(isNew ? 'Recipe created.' : 'Recipe saved.')
      if (isNew) await navigate({ to: '/recipes/$id', params: { id: savedId }, search: {}, replace: true })
    },
    onError: toastError,
  })

  // Built once: line keys are random, and TanStack Form re-applies changed defaults on every render.
  const [defaultValues] = useState<Values>(() => ({
    name: r.name,
    kind: r.kind,
    category: r.category,
    description: r.description ?? '',
    method: r.method ?? '',
    yieldQty: formatQty(r.yieldQty),
    yieldUnit: r.yieldUnit,
    density: r.densityGPerMl ? formatQty(r.densityGPerMl) : '',
    each: r.gramsPerEach ? formatQty(r.gramsPerEach) : '',
    price: r.menuPriceCents !== null ? centsToDecimal(r.menuPriceCents) : '',
    target: r.targetPct !== null ? formatQty(Math.round(r.targetPct * 1000) / 10) : '',
    onMenu: r.onMenu,
    lines: r.lines.map((l) => ({ key: newKey(), ingredientId: l.ingredientId, subRecipeId: l.subRecipeId, qty: formatQty(l.qty), unit: l.unit, note: l.note ?? '' })),
  }))

  const form = useForm({
    defaultValues,
    validators: {
      onSubmit: ({ value }) => {
        const { errors } = toPayload(value, r.id)
        return Object.keys(errors).length ? { fields: errors } : undefined
      },
    },
    onSubmit: async ({ value, formApi }) => {
      const { payload } = toPayload(value, r.id)
      if (!payload) return
      await save.mutateAsync(payload)
      setBaseline(comparable(value))
      formApi.reset(value)
    },
  })

  const values = useStore(form.store, (s) => s.values)
  // Dirty means different from what was last saved, not merely touched (typing a value back is not a change).
  const [baseline, setBaseline] = useState(() => comparable(defaultValues))
  const isDirty = comparable(values) !== baseline
  useBlocker({
    shouldBlockFn: () => isDirty && !save.isPending && !window.confirm('You have unsaved changes. Leave without saving?'),
    enableBeforeUnload: () => isDirty,
  })

  // Live cost: the saved recipes plus this one as it is in the form.
  const editingId = r.id ?? NEW_ID
  const live = useMemo(() => {
    const recipes = new Map(allRecipes)
    recipes.set(editingId, liveRecipe(values, editingId))
    const ctx = makeContext(data.ingredients, [...recipes.values()])
    try {
      return { cost: costRecipe(editingId, ctx), loop: null as string | null }
    } catch (err) {
      return { cost: null, loop: err instanceof Error ? err.message : 'Recipe loop' }
    }
  }, [values, allRecipes, data.ingredients, editingId])

  const options: SourceOption[] = useMemo(
    () => [
      ...data.preps
        .filter((p) => p.id !== r.id)
        .map((p) => ({
          id: p.id,
          name: p.name,
          kind: 'recipe' as const,
          hint: 'batch',
          disabled: !!r.id && wouldCreateCycle(r.id, p.id, allRecipes),
        })),
      ...data.ingredients.map((i) => ({ id: i.id, name: i.name, kind: 'ingredient' as const })),
    ],
    [data.preps, data.ingredients, r.id, allRecipes],
  )

  function sourceFacts(line: LineValues): { dimension: Dimension; units: Unit[] } | null {
    if (line.ingredientId) {
      const ing = ingredientsById.get(line.ingredientId)
      return ing ? { dimension: ing.dimension, units: usableUnits(ing.dimension, ing) } : null
    }
    if (line.subRecipeId) {
      const p = prepsById.get(line.subRecipeId)
      return p ? { dimension: p.dimension, units: usableUnits(p.dimension, p) } : null
    }
    return null
  }

  const kindLabel = values.kind === 'dish' ? 'Dish' : 'Batch recipe'
  const canPrice = data.showMoney && data.canEditPrice

  return (
    <Page wide>
      <Link to="/recipes" search={{ tab: values.kind === 'prep' ? 'batch' : undefined }} className="mb-3 inline-flex items-center gap-1 text-[13px] text-muted-foreground hover:text-foreground">
        <ArrowLeft className="size-3.5" /> Recipes
      </Link>

      <form
        noValidate
        onSubmit={(e) => {
          e.preventDefault()
          void form.handleSubmit()
        }}
      >
        <div className="mb-6 flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
          <div className="min-w-0 flex-1">
            <div className="mb-1.5 flex items-center gap-2 text-[13px] text-muted-foreground">
              {values.kind === 'prep' && <CookingPot className="size-3.5 text-brand" />}
              {kindLabel}
              {data.usedBy.length > 0 && <span>· used in {data.usedBy.length} recipe{data.usedBy.length === 1 ? '' : 's'}</span>}
            </div>
            <form.Field name="name">
              {(f) => (
                <div>
                  <input
                    aria-label="Recipe name"
                    placeholder={values.kind === 'dish' ? 'Dish name' : 'Batch recipe name'}
                    disabled={disabled}
                    value={f.state.value}
                    onChange={(e) => f.handleChange(e.target.value)}
                    onBlur={f.handleBlur}
                    className="display -mx-2 w-full max-w-3xl rounded-lg bg-transparent px-2 py-0.5 text-[40px] leading-tight outline-none placeholder:text-muted-foreground/50 hover:bg-white/[0.03] focus:bg-white/[0.04] focus:ring-2 focus:ring-ring disabled:hover:bg-transparent"
                  />
                  {f.state.meta.errors.length > 0 && <p className="mt-1 text-[13px] text-destructive">Give the recipe a name.</p>}
                </div>
              )}
            </form.Field>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {!isNew && (
              <Button asChild variant="outline" size="sm">
                <a href={`/api/sheets/${id}`} target="_blank" rel="noreferrer">
                  <FileDown /> Costing sheet
                </a>
              </Button>
            )}
            {!isNew && data.canEdit && <DuplicateButton id={id} />}
            {!isNew && data.canEdit && <DeleteRecipe id={id} name={r.name} usedBy={data.usedBy} />}
            {data.canEdit && (
              <form.Subscribe selector={(s) => s.isSubmitting}>
                {(submitting) => (
                  <Button type="submit" size="sm" disabled={submitting || (!isNew && !isDirty)}>
                    {submitting && <Loader2 className="animate-spin" />}
                    {isNew ? 'Create recipe' : isDirty ? 'Save changes' : 'Saved'}
                  </Button>
                )}
              </form.Subscribe>
            )}
          </div>
        </div>

        <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_360px]">
          <div className="grid min-w-0 content-start gap-6">
            <Panel title="Ingredients" description={`Quantities are what goes into the ${values.kind === 'dish' ? 'dish' : 'batch'}, after trimming. Any unit works.`} bodyClassName="pb-1">
              <form.Field name="lines" mode="array">
                {(linesField) => (
                  <div>
                    <div className="hidden grid-cols-[minmax(0,1fr)_86px_96px_minmax(0,0.7fr)_92px_32px] gap-2 border-b px-5 py-2 text-xs font-medium text-muted-foreground md:grid">
                      <span>Ingredient or batch recipe</span>
                      <span className="text-right">Quantity</span>
                      <span>Unit</span>
                      <span>Note</span>
                      <span className="text-right">Cost</span>
                      <span />
                    </div>
                    {linesField.state.value.length === 0 && (
                      <p className="px-5 py-6 text-center text-[13px] text-muted-foreground">No ingredients yet. Add the first one below.</p>
                    )}
                    {linesField.state.value.map((line, i) => {
                      const facts = sourceFacts(line)
                      const lineCost = live.cost?.lines[i]
                      const share = live.cost && lineCost?.costCents != null && live.cost.totalCents > 0 ? lineCost.costCents / live.cost.totalCents : 0
                      const source = line.ingredientId
                        ? (options.find((o) => o.id === line.ingredientId) ?? null)
                        : line.subRecipeId
                          ? (options.find((o) => o.id === line.subRecipeId) ?? null)
                          : null
                      return (
                        <div key={line.key} className="grid grid-cols-[minmax(0,1fr)_86px_96px] items-start gap-2 border-b px-5 py-2.5 last:border-b-0 md:grid-cols-[minmax(0,1fr)_86px_96px_minmax(0,0.7fr)_92px_32px] md:items-center">
                          <div className="col-span-3 md:col-span-1">
                            <LineSourcePicker
                              value={source}
                              options={options}
                              disabled={disabled}
                              onChange={(o) => {
                                const next = { ...line, ingredientId: o.kind === 'ingredient' ? o.id : null, subRecipeId: o.kind === 'recipe' ? o.id : null }
                                const f = sourceFacts(next)
                                if (f && !f.units.includes(next.unit)) next.unit = BASE_UNIT[f.dimension] as Unit
                                linesField.replaceValue(i, next)
                              }}
                            />
                          </div>
                          <form.Field name={`lines[${i}].qty`}>
                            {(f) => (
                              <div>
                                <Input
                                  aria-label="Quantity"
                                  inputMode="decimal"
                                  disabled={disabled}
                                  className={cn('num h-8 text-right', f.state.meta.errors.length && 'border-destructive')}
                                  value={f.state.value}
                                  onChange={(e) => f.handleChange(e.target.value)}
                                />
                              </div>
                            )}
                          </form.Field>
                          <form.Field name={`lines[${i}].unit`}>
                            {(f) => (
                              <UnitSelect size="sm" value={f.state.value} onChange={(u) => f.handleChange(u)} units={facts?.units} disabled={disabled || !facts} />
                            )}
                          </form.Field>
                          <form.Field name={`lines[${i}].note`}>
                            {(f) => (
                              <Input
                                aria-label="Note"
                                placeholder="Note"
                                disabled={disabled}
                                className="col-span-2 h-8 md:col-span-1"
                                value={f.state.value}
                                onChange={(e) => f.handleChange(e.target.value)}
                              />
                            )}
                          </form.Field>
                          <div className="text-right">
                            {lineCost?.error ? (
                              <span className="inline-flex items-center gap-1 text-xs text-destructive" title={lineCost.error}>
                                <TriangleAlert className="size-3.5" /> {lineCost.costCents === null ? 'No cost' : formatMoney(lineCost.costCents, currency)}
                              </span>
                            ) : (
                              <>
                                <span className="num block text-[13px]">{lineCost?.costCents != null ? formatMoney(lineCost.costCents, currency) : '—'}</span>
                                <span className="mt-1 ml-auto block h-1 w-14 rounded-full bg-muted">
                                  <span className="block h-1 rounded-full bg-money/70" style={{ width: `${Math.round(share * 100)}%` }} />
                                </span>
                              </>
                            )}
                            {!disabled && (
                              <button type="button" className="mt-1 text-xs text-muted-foreground underline underline-offset-2 md:hidden" onClick={() => linesField.removeValue(i)}>
                                Remove
                              </button>
                            )}
                          </div>
                          <div className="hidden md:block">
                            {!disabled && (
                              <Button type="button" variant="ghost" size="icon" className="size-8 text-muted-foreground" aria-label="Remove line" onClick={() => linesField.removeValue(i)}>
                                <X />
                              </Button>
                            )}
                          </div>
                          {lineCost?.error && <p className="col-span-3 text-xs text-destructive md:col-span-6">{lineCost.error}</p>}
                        </div>
                      )
                    })}
                    {!disabled && (
                      <div className="px-5 py-3">
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => linesField.pushValue({ key: newKey(), ingredientId: null, subRecipeId: null, qty: '', unit: 'g', note: '' })}
                        >
                          <Plus /> Add ingredient
                        </Button>
                      </div>
                    )}
                  </div>
                )}
              </form.Field>
            </Panel>

            <Panel title="Details">
              <fieldset disabled={disabled} className="grid gap-4 px-5 py-5 sm:grid-cols-2">
                <form.Field name="category">
                  {(f) => (
                    <Field label="Category" htmlFor="category" errors={f.state.meta.errors}>
                      <Input id="category" list="recipe-categories" value={f.state.value} onChange={(e) => f.handleChange(e.target.value)} />
                      <datalist id="recipe-categories">
                        {data.categories.map((c) => (
                          <option key={c} value={c} />
                        ))}
                      </datalist>
                    </Field>
                  )}
                </form.Field>
                <div className="grid grid-cols-[minmax(0,1fr)_120px] gap-2">
                  <form.Field name="yieldQty">
                    {(f) => (
                      <Field label={values.kind === 'dish' ? 'Makes' : 'Batch makes'} htmlFor="yieldQty" errors={f.state.meta.errors}>
                        <Input id="yieldQty" inputMode="decimal" className="num" value={f.state.value} onChange={(e) => f.handleChange(e.target.value)} />
                      </Field>
                    )}
                  </form.Field>
                  <form.Field name="yieldUnit">
                    {(f) => (
                      <Field label="Unit" htmlFor="yieldUnit">
                        {values.kind === 'dish' ? (
                          <Input id="yieldUnit" value="portions" disabled readOnly />
                        ) : (
                          <UnitSelect id="yieldUnit" value={f.state.value} onChange={(u) => f.handleChange(u)} units={['g', 'kg', 'oz', 'lb', 'ml', 'l', 'qt', 'gal', 'ea']} disabled={disabled} />
                        )}
                      </Field>
                    )}
                  </form.Field>
                </div>
                <form.Field name="description">
                  {(f) => (
                    <Field label={values.kind === 'dish' ? 'Menu description' : 'Description'} htmlFor="description" className="sm:col-span-2">
                      <Input id="description" value={f.state.value} onChange={(e) => f.handleChange(e.target.value)} />
                    </Field>
                  )}
                </form.Field>
                {values.kind === 'prep' && (
                  <>
                    <form.Field name="density">
                      {(f) => (
                        <Field label="Density (g per ml)" htmlFor="density" errors={f.state.meta.errors} hint="Lets dishes use this by volume and by weight.">
                          <Input id="density" inputMode="decimal" className="num" placeholder="e.g. 0.95" value={f.state.value} onChange={(e) => f.handleChange(e.target.value)} />
                        </Field>
                      )}
                    </form.Field>
                    <form.Field name="each">
                      {(f) => (
                        <Field label="Weight per piece (g)" htmlFor="each" errors={f.state.meta.errors} hint="Only for batches counted in pieces.">
                          <Input id="each" inputMode="decimal" className="num" value={f.state.value} onChange={(e) => f.handleChange(e.target.value)} />
                        </Field>
                      )}
                    </form.Field>
                  </>
                )}
                {values.kind === 'dish' && (
                  <form.Field name="onMenu">
                    {(f) => (
                      <label className="flex items-center gap-3 text-[13px] sm:col-span-2">
                        <Switch checked={f.state.value} onCheckedChange={(on) => f.handleChange(on)} disabled={disabled} />
                        <span>
                          <span className="font-medium">On the menu</span>
                          <span className="block text-muted-foreground">Dishes off the menu are left out of menu pricing and menu engineering.</span>
                        </span>
                      </label>
                    )}
                  </form.Field>
                )}
              </fieldset>
            </Panel>

            <Panel title="Method">
              <form.Field name="method">
                {(f) => (
                  <div className="p-5">
                    <Textarea
                      aria-label="Method"
                      rows={5}
                      disabled={disabled}
                      placeholder="Prep and cooking notes for the team"
                      value={f.state.value}
                      onChange={(e) => f.handleChange(e.target.value)}
                    />
                  </div>
                )}
              </form.Field>
            </Panel>
          </div>

          <aside className="xl:sticky xl:top-6 xl:self-start">
            <CostPanel
              priceInputs={
                <>
                <form.Field name="price">
                  {(f) => (
                    <Field label="Menu price" htmlFor="price" errors={f.state.meta.errors}>
                      <Input id="price" inputMode="decimal" className="num" placeholder="0.00" disabled={!canPrice} value={f.state.value} onChange={(e) => f.handleChange(e.target.value)} />
                    </Field>
                  )}
                </form.Field>
                <form.Field name="target">
                  {(f) => (
                    <Field label="Target food cost %" htmlFor="target" errors={f.state.meta.errors}>
                      <Input
                        id="target"
                        inputMode="decimal"
                        className="num"
                        placeholder={`${formatQty(Math.round(data.settings.defaultTargetPct * 1000) / 10)} (default)`}
                        disabled={!canPrice}
                        value={f.state.value}
                        onChange={(e) => f.handleChange(e.target.value)}
                      />
                    </Field>
                  )}
                </form.Field>
                </>
              }
              onUseSuggested={(cents) => form.setFieldValue('price', centsToDecimal(cents))}
              values={values}
              cost={live.cost}
              loop={live.loop}
              data={data}
              currency={currency}
            />
          </aside>
        </div>
      </form>
    </Page>
  )
}

function CostPanel({
  priceInputs,
  onUseSuggested,
  values,
  cost,
  loop,
  data,
  currency,
}: {
  priceInputs: ReactNode
  onUseSuggested: (cents: number) => void
  values: Values
  cost: RecipeCost | null
  loop: string | null
  data: RecipeEditorData
  currency: Currency
}) {
  const isDish = values.kind === 'dish'
  const yieldQty = num(values.yieldQty) ?? 0
  const perPortion = cost && yieldQty > 0 ? cost.totalCents / yieldQty : null
  const priceCents = values.price.trim() ? parseMoney(values.price) : null
  const ownTarget = num(values.target)
  const target = ownTarget !== null && ownTarget > 0 && ownTarget < 100 ? ownTarget / 100 : data.settings.defaultTargetPct
  const check = perPortion !== null ? checkPrice(perPortion, priceCents, target, data.settings.priceStepCents) : null
  const canPrice = data.showMoney && data.canEditPrice

  // Biggest cost lines first.
  const breakdown = useMemo(() => {
    if (!cost) return []
    return values.lines
      .map((l, i) => {
        const name = l.ingredientId
          ? data.ingredients.find((x) => x.id === l.ingredientId)?.name
          : data.preps.find((x) => x.id === l.subRecipeId)?.name
        return { name: name ?? '', cents: cost.lines[i]?.costCents ?? 0 }
      })
      .filter((x) => x.name && x.cents > 0)
      .sort((a, b) => b.cents - a.cents)
      .slice(0, 5)
  }, [cost, values.lines, data.ingredients, data.preps])

  const perUnit = !isDish && cost ? prepUnitCost(cost, values, currency) : null

  return (
    <div className="grid gap-4">
      {/* The live cost, printed as a pass ticket and stamped when it has a menu price. */}
      <Ticket innerClassName="px-6 pt-7 pb-7">
        <div className="num flex justify-between gap-3 text-[11px] text-ink-muted">
          <span className="truncate">{isDish ? `${(values.category || 'Dish').toUpperCase()} · LIVE COST` : 'BATCH RECIPE · LIVE COST'}</span>
          {isDish && <span className="shrink-0">{yieldQty === 1 ? '1 PORTION' : `${formatQty(yieldQty)} PORTIONS`}</span>}
        </div>
        <hr className="rule-dashed my-3 text-ink" />
        <p className="display text-[30px] break-words">{values.name || 'Untitled recipe'}</p>
        {loop ? (
          <p className="mt-3 border-2 border-dashed border-current px-3 py-2 text-[13px] text-[oklch(0.5_0.2_29)]">{loop}</p>
        ) : (
          <>
            <div className="mt-4 flex items-baseline justify-between gap-3">
              <span className="display text-[20px]">{isDish ? 'Cost per portion' : 'Batch cost'}</span>
              <Roll value={formatMoney(isDish ? (perPortion ?? 0) : (cost?.totalCents ?? 0), currency)} className="num text-[28px] font-bold" />
            </div>
            <div className="num mt-1 flex justify-between text-[12.5px] text-ink-muted">
              {isDish ? (
                yieldQty === 1 ? null : (
                  <>
                    <span>Whole batch</span>
                    <span>{formatMoney(cost?.totalCents ?? 0, currency)}</span>
                  </>
                )
              ) : (
                <>
                  <span>Per unit</span>
                  <span>{perUnit ?? '—'}</span>
                </>
              )}
            </div>
          </>
        )}

        {isDish && data.showMoney && check && (
          <>
            <hr className="rule-dashed my-3 text-ink" />
            <dl className="num space-y-1.5 text-[13px]">
              <div className="flex justify-between">
                <dt>Menu price</dt>
                <dd>{check.priceCents ? formatMoney(check.priceCents, currency) : '—'}</dd>
              </div>
              <div className="flex justify-between">
                <dt>Food cost · target {formatPercent(target, 0)}</dt>
                <dd className={cn('font-bold', check.overTarget && 'text-[oklch(0.52_0.21_29)]')}>
                  {check.foodCostPct === null ? '—' : <Roll value={formatPercent(check.foodCostPct)} />}
                </dd>
              </div>
              <div className="flex justify-between">
                <dt>Margin</dt>
                <dd>{check.marginCents === null ? '—' : <Roll value={formatMoney(check.marginCents, currency)} />}</dd>
              </div>
              <div className="flex justify-between">
                <dt>Suggested price</dt>
                <dd className="font-bold">{check.suggestedPriceCents === null ? '—' : <Roll value={formatMoney(check.suggestedPriceCents, currency)} />}</dd>
              </div>
            </dl>
            {check.foodCostPct !== null && <PaperBar pct={check.foodCostPct} target={target} />}
            <div className="mt-4 flex min-h-16 items-end justify-between gap-3">
              <Barcode className="w-32" />
              {check.priceCents ? (
                check.overTarget ? (
                  <Stamp key="over" sub={`${formatPoints(check.gap)} over`}>
                    Over target
                  </Stamp>
                ) : (
                  <Stamp key="ok" tone="good" rotate={-8}>
                    On target
                  </Stamp>
                )
              ) : null}
            </div>
          </>
        )}
        {isDish && !data.showMoney && <p className="mt-4 text-[12.5px] text-ink-muted">Menu prices and margins are visible to the owner.</p>}
      </Ticket>

      {isDish && (
        <Panel>
          <DishImage image={data.recipe.image} name={values.name || 'Dish'} className="aspect-[16/9] w-full rounded-t-[7px]" />
          {data.showMoney && (
            <div className="p-5">
              <div className="grid grid-cols-2 gap-3">{priceInputs}</div>
              <p className="mt-2 text-xs text-muted-foreground">
                The suggested price hits the target, rounded up to {formatMoney(data.settings.priceStepCents, currency)}.
              </p>
              {canPrice && check && check.suggestedPriceCents !== null && check.suggestedPriceCents !== check.priceCents && (
                <Button type="button" size="sm" className="mt-3 w-full" onClick={() => onUseSuggested(check.suggestedPriceCents!)}>
                  Use suggested price {formatMoney(check.suggestedPriceCents, currency)}
                </Button>
              )}
            </div>
          )}
        </Panel>
      )}

      {breakdown.length > 0 && cost && cost.totalCents > 0 && (
        <Panel title="Where the money goes">
          <ul className="grid gap-2.5 px-5 py-4">
            {breakdown.map((b, i) => {
              const share = b.cents / cost.totalCents
              return (
                <li key={`${b.name}-${i}`} className="text-[13px]">
                  <div className="flex items-baseline justify-between gap-3">
                    <span className="truncate">{b.name}</span>
                    <span className="num shrink-0 text-muted-foreground">{Math.round(share * 100)}%</span>
                  </div>
                  <div className="mt-1 h-1.5 rounded-full bg-muted">
                    <div className="h-1.5 rounded-full bg-money/70" style={{ width: `${Math.max(2, share * 100)}%` }} />
                  </div>
                </li>
              )
            })}
          </ul>
        </Panel>
      )}

      <Panel title="Allergens">
        <div className="px-5 py-4">
          <AllergenChips allergens={cost?.allergens ?? []} max={14} />
          <p className="mt-2 text-xs text-muted-foreground">From every ingredient, including those inside batch recipes.</p>
        </div>
      </Panel>

      {data.usedBy.length > 0 && (
        <Panel title="Used in">
          <ul className="divide-y">
            {data.usedBy.map((u) => (
              <li key={u.id}>
                <Link to="/recipes/$id" params={{ id: u.id }} className="block px-5 py-2.5 text-[13px] hover:bg-muted/50">
                  {u.name}
                </Link>
              </li>
            ))}
          </ul>
        </Panel>
      )}

      {cost && cost.errors.length > 0 && (
        <div className="rounded-xl border border-destructive/30 bg-destructive-soft px-4 py-3 text-[13px] text-destructive">
          <p className="flex items-center gap-1.5 font-medium">
            <TriangleAlert className="size-4" /> Some lines have no cost
          </p>
          <ul className="mt-1 list-disc pl-5">
            {[...new Set(cost.errors)].map((e) => (
              <li key={e}>{e}</li>
            ))}
          </ul>
        </div>
      )}
    </div>
  )
}

function prepUnitCost(cost: RecipeCost, values: Values, currency: Currency): string {
  const unit = values.yieldUnit
  const dim = dimensionOf(unit)
  if (dim === 'mass') return `${formatMoney(cost.perBaseCents * 1000, currency)} / kg`
  if (dim === 'volume') return `${formatMoney(cost.perBaseCents * 1000, currency)} / L`
  return `${formatMoney(cost.perBaseCents, currency)} / ${UNITS[unit].label}`
}

function DuplicateButton({ id }: { id: string }) {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const dup = useMutation({
    mutationFn: () => duplicateRecipeFn({ data: { id } }),
    onSuccess: async ({ id: copyId }) => {
      await queryClient.invalidateQueries({ queryKey: ['recipes'] })
      toast.success('Copy created. It’s off the menu until you switch it on.')
      await navigate({ to: '/recipes/$id', params: { id: copyId } })
    },
    onError: toastError,
  })
  return (
    <Button type="button" variant="outline" size="sm" onClick={() => dup.mutate()} disabled={dup.isPending}>
      {dup.isPending ? <Loader2 className="animate-spin" /> : <Copy />} Duplicate
    </Button>
  )
}

function DeleteRecipe({ id, name, usedBy }: { id: string; name: string; usedBy: { id: string; name: string }[] }) {
  const queryClient = useQueryClient()
  const navigate = useNavigate()
  const [open, setOpen] = useState(false)
  const del = useMutation({
    mutationFn: () => deleteRecipeFn({ data: { id } }),
    onSuccess: async () => {
      setOpen(false)
      queryClient.removeQueries({ queryKey: ['recipes', id] })
      await Promise.all(COSTING_KEYS.map((key) => queryClient.invalidateQueries({ queryKey: key })))
      toast.success(`${name} deleted.`)
      await navigate({ to: '/recipes' })
    },
    onError: toastError,
  })
  return (
    <AlertDialog open={open} onOpenChange={setOpen}>
      <AlertDialogTrigger asChild>
        <Button type="button" variant="outline" size="sm" aria-label="Delete recipe">
          <Trash2 />
        </Button>
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Delete {name}?</AlertDialogTitle>
          <AlertDialogDescription>
            {usedBy.length > 0
              ? `It’s used in ${usedBy.map((u) => u.name).join(', ')}. Remove it from those recipes first.`
              : 'Its sales counts are deleted too. This can’t be undone.'}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Cancel</AlertDialogCancel>
          {usedBy.length === 0 && (
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              disabled={del.isPending}
              onClick={(e) => {
                e.preventDefault()
                del.mutate()
              }}
            >
              {del.isPending && <Loader2 className="animate-spin" />} Delete
            </AlertDialogAction>
          )}
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}

/** Food cost against the target, printed in ink on the ticket. */
function PaperBar({ pct, target }: { pct: number; target: number }) {
  const max = Math.max(0.5, target * 1.6)
  const over = pct > target + 1e-6
  return (
    <div className="relative mt-3 h-2 bg-ink/10" aria-hidden="true">
      <div
        className={cn('absolute inset-y-0 left-0 transition-[width] duration-700 ease-out', over ? 'bg-[oklch(0.56_0.21_29)]' : 'bg-ink')}
        style={{ width: `${Math.min(1, pct / max) * 100}%` }}
      />
      <div className="absolute -top-1 h-4 w-0.5 bg-ink" style={{ left: `${(target / max) * 100}%` }} />
    </div>
  )
}
