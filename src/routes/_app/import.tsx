import { keepPreviousData, useMutation, useQuery, useQueryClient, useSuspenseQuery } from '@tanstack/react-query'
import { createFileRoute, Link } from '@tanstack/react-router'
import { ArrowLeft, ArrowRight, Check, CircleAlert, CircleCheck, FileSpreadsheet, Loader2, Minus, Upload } from 'lucide-react'
import { useMemo, useRef, useState } from 'react'
import { toast } from 'sonner'
import { OverTargetBadge } from '@/components/money'
import { EmptyState, Page, PageHeader, Panel } from '@/components/page'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { can } from '@/core/permissions'
import { formatMoney, parseMoney, type Currency } from '@/core/money'
import { IMPORT_FIELDS, type ColumnMapping, type ImportField } from '@/core/price-import'
import { applyPriceImportFn, parsePriceFileFn, previewPriceImportFn } from '@/functions/imports'
import { toastError } from '@/lib/errors'
import { formatDate, formatPack, formatSignedPercent, plural } from '@/lib/format'
import { COSTING_KEYS, importsQuery } from '@/lib/queries'
import { cn } from '@/lib/utils'

export const Route = createFileRoute('/_app/import')({
  loader: ({ context }) => context.queryClient.ensureQueryData(importsQuery),
  head: () => ({ meta: [{ title: 'Price import · Yield' }] }),
  component: ImportPage,
})

type Parsed = Awaited<ReturnType<typeof parsePriceFileFn>>
type Applied = Awaited<ReturnType<typeof applyPriceImportFn>>

const SAMPLES = [
  { file: 'cascade-price-list-2026-12-14.csv', label: 'Cascade Foodservice', note: 'CSV · dairy, oils and dry goods' },
  { file: 'bellwether-meats-2026-12-14.xlsx', label: 'Bellwether Meats', note: 'Excel · beef prices up' },
]

const STEPS = ['Upload', 'Match columns', 'Review changes', 'Done']

function ImportPage() {
  const { viewer } = Route.useRouteContext()
  const { data: history } = useSuspenseQuery(importsQuery)
  const [parsed, setParsed] = useState<Parsed | null>(null)
  const [step, setStep] = useState(0)
  const [mapping, setMapping] = useState<ColumnMapping>({})
  const [supplierId, setSupplierId] = useState<string | null>(null)
  const [overrides, setOverrides] = useState<Record<string, string | null>>({})
  const [skipped, setSkipped] = useState<Set<number>>(new Set())
  const [applied, setApplied] = useState<Applied | null>(null)
  const queryClient = useQueryClient()
  const canImport = can(viewer.role, 'importPrices')

  const parse = useMutation({
    mutationFn: (file: File) => {
      const form = new FormData()
      form.set('file', file)
      return parsePriceFileFn({ data: form })
    },
    onSuccess: (result) => {
      setParsed(result)
      setMapping(result.mapping)
      setSupplierId(result.supplierGuess)
      setOverrides({})
      setSkipped(new Set())
      setStep(1)
    },
    onError: toastError,
  })

  async function loadSample(file: string) {
    const res = await fetch(`/samples/${file}`)
    const blob = await res.blob()
    parse.mutate(new File([blob], file, { type: blob.type }))
  }

  const preview = useQuery({
    queryKey: ['import-preview', parsed?.fileName, parsed?.rows.length, mapping, supplierId, overrides],
    queryFn: () => previewPriceImportFn({ data: { rows: parsed!.rows, mapping, supplierId, overrides } }),
    enabled: !!parsed && step >= 2 && mapping.price !== undefined,
    placeholderData: keepPreviousData,
  })

  const updates = preview.data?.rows.filter((r) => r.status === 'update') ?? []
  const toApply = updates.filter((r) => !skipped.has(r.rowIndex)).map((r) => r.rowIndex)

  const apply = useMutation({
    mutationFn: () =>
      applyPriceImportFn({ data: { rows: parsed!.rows, mapping, supplierId, overrides, fileName: parsed!.fileName, apply: toApply } }),
    onSuccess: async (result) => {
      setApplied(result)
      setStep(3)
      await Promise.all(COSTING_KEYS.map((key) => queryClient.invalidateQueries({ queryKey: key })))
      toast.success(`${plural(result.updated, 'price')} updated. Every dish was recalculated.`)
    },
    onError: toastError,
  })

  function reset() {
    setParsed(null)
    setApplied(null)
    setStep(0)
  }

  return (
    <Page wide>
      <PageHeader
        title="Price import"
        description="Upload a supplier’s price list. Check the matches, see which dishes it affects, then apply. Every change is kept in each ingredient’s price history."
      />

      <ol className="mb-6 flex flex-wrap items-center gap-2 text-[13px]">
        {STEPS.map((label, i) => (
          <li key={label} className="flex items-center gap-2">
            <span
              className={cn(
                'grid size-6 place-items-center rounded-full border text-xs font-medium',
                i < step && 'border-brand bg-brand text-brand-foreground',
                i === step && 'border-brand text-brand',
                i > step && 'text-muted-foreground',
              )}
            >
              {i < step ? <Check className="size-3.5" /> : i + 1}
            </span>
            <span className={cn(i === step ? 'font-medium' : 'text-muted-foreground')}>{label}</span>
            {i < STEPS.length - 1 && <span className="mx-1 h-px w-6 bg-border" />}
          </li>
        ))}
      </ol>

      {!canImport ? (
        <Panel>
          <EmptyState title="Your role can’t import prices">The owner or a chef can import supplier price lists.</EmptyState>
        </Panel>
      ) : step === 0 ? (
        <UploadStep onFile={(f) => parse.mutate(f)} onSample={loadSample} busy={parse.isPending} />
      ) : step === 1 && parsed ? (
        <MappingStep
          parsed={parsed}
          mapping={mapping}
          setMapping={setMapping}
          supplierId={supplierId}
          setSupplierId={setSupplierId}
          suppliers={history.suppliers}
          onBack={reset}
          onNext={() => setStep(2)}
        />
      ) : step === 2 && parsed ? (
        <ReviewStep
          parsed={parsed}
          preview={preview.data}
          loading={preview.isFetching}
          error={preview.error}
          skipped={skipped}
          toggle={(row) => setSkipped((s) => (s.has(row) ? new Set([...s].filter((x) => x !== row)) : new Set([...s, row])))}
          setOverride={(row, id) => setOverrides((o) => ({ ...o, [row]: id }))}
          count={toApply.length}
          onBack={() => setStep(1)}
          onApply={() => apply.mutate()}
          applying={apply.isPending}
          currency={viewer.settings.currency}
        />
      ) : applied ? (
        <DoneStep result={applied} currency={viewer.settings.currency} onAgain={reset} />
      ) : null}

      {step === 0 && (
        <Panel title="Recent imports" className="mt-6" bodyClassName="divide-y">
          {history.imports.length === 0 ? (
            <EmptyState title="No imports yet" />
          ) : (
            history.imports.map((imp) => (
              <div key={imp.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-5 py-3 text-[13px]">
                <FileSpreadsheet className="size-4 text-muted-foreground" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium">{imp.fileName}</span>
                  <span className="block text-xs text-muted-foreground">
                    {imp.supplierName ?? 'No supplier'} · {formatDate(imp.createdAt)}
                    {imp.byName ? ` · ${imp.byName}` : ''}
                  </span>
                </span>
                <span className="text-muted-foreground">
                  {plural(imp.updatedCount, 'price')} updated · {plural(imp.marginDrops.length, 'dish', 'dishes')} cost more
                </span>
              </div>
            ))
          )}
        </Panel>
      )}
    </Page>
  )
}

function UploadStep({ onFile, onSample, busy }: { onFile: (f: File) => void; onSample: (file: string) => void; busy: boolean }) {
  const input = useRef<HTMLInputElement>(null)
  const [dragging, setDragging] = useState(false)
  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
      <Panel>
        <button
          type="button"
          onClick={() => input.current?.click()}
          onDragOver={(e) => {
            e.preventDefault()
            setDragging(true)
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(e) => {
            e.preventDefault()
            setDragging(false)
            const f = e.dataTransfer.files[0]
            if (f) onFile(f)
          }}
          className={cn(
            'm-5 flex w-[calc(100%-2.5rem)] flex-col items-center justify-center gap-3 rounded-lg border-2 border-dashed px-6 py-14 text-center transition-colors',
            dragging ? 'border-brand bg-brand/5' : 'hover:border-brand/40 hover:bg-muted/40',
          )}
        >
          <span className="grid size-11 place-items-center rounded-full bg-muted text-muted-foreground">
            {busy ? <Loader2 className="size-5 animate-spin" /> : <Upload className="size-5" />}
          </span>
          <span className="text-sm font-medium">Drop a price list here, or choose a file</span>
          <span className="text-[13px] text-muted-foreground">CSV or Excel (.xlsx), up to 2 MB. Most supplier portals export one of these.</span>
        </button>
        <input
          ref={input}
          type="file"
          accept=".csv,.xlsx,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0]
            if (f) onFile(f)
            e.target.value = ''
          }}
        />
      </Panel>
      <Panel title="No file to hand?" description="Try a sample price list from one of the kitchen’s suppliers.">
        <ul className="divide-y">
          {SAMPLES.map((s) => (
            <li key={s.file}>
              <button type="button" disabled={busy} onClick={() => onSample(s.file)} className="flex w-full items-center gap-3 px-5 py-3 text-left hover:bg-muted/50 disabled:opacity-60">
                <FileSpreadsheet className="size-4 text-brand" />
                <span className="min-w-0 flex-1">
                  <span className="block text-[13.5px] font-medium">{s.label}</span>
                  <span className="block text-xs text-muted-foreground">{s.note}</span>
                </span>
                <ArrowRight className="size-4 text-muted-foreground" />
              </button>
            </li>
          ))}
        </ul>
      </Panel>
    </div>
  )
}

function MappingStep({
  parsed,
  mapping,
  setMapping,
  supplierId,
  setSupplierId,
  suppliers,
  onBack,
  onNext,
}: {
  parsed: Parsed
  mapping: ColumnMapping
  setMapping: (m: ColumnMapping) => void
  supplierId: string | null
  setSupplierId: (id: string | null) => void
  suppliers: { id: string; name: string }[]
  onBack: () => void
  onNext: () => void
}) {
  const hasMatchKey = mapping.sku !== undefined || mapping.name !== undefined
  return (
    <div className="grid gap-6 xl:grid-cols-[380px_minmax(0,1fr)]">
      <Panel title="Which column is which?" description={`${parsed.fileName} · ${plural(parsed.rows.length, 'row')}. We guessed from the headings.`}>
        <div className="grid gap-3 px-5 py-4">
          <label className="grid gap-1.5 text-[13px]">
            <span className="font-medium">Supplier</span>
            <Select value={supplierId ?? 'none'} onValueChange={(v) => setSupplierId(v === 'none' ? null : v)}>
              <SelectTrigger className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="none">Not sure / several</SelectItem>
                {suppliers.map((s) => (
                  <SelectItem key={s.id} value={s.id}>
                    {s.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <span className="text-xs text-muted-foreground">Item codes are matched against this supplier’s codes.</span>
          </label>
          {IMPORT_FIELDS.map((f) => (
            <label key={f.field} className="grid grid-cols-[120px_minmax(0,1fr)] items-center gap-3 text-[13px]">
              <span>
                <span className="font-medium">{f.label}</span>
                {f.required && <span className="text-destructive"> *</span>}
              </span>
              <Select
                value={mapping[f.field] === undefined ? 'none' : String(mapping[f.field])}
                onValueChange={(v) => setMapping({ ...mapping, [f.field]: v === 'none' ? undefined : Number(v) } as Record<ImportField, number | undefined>)}
              >
                <SelectTrigger size="sm" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">Not in this file</SelectItem>
                  {parsed.headers.map((h, i) => (
                    <SelectItem key={i} value={String(i)}>
                      {h}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </label>
          ))}
          {!hasMatchKey && <p className="text-[13px] text-destructive">Choose an item code or a description column so rows can be matched.</p>}
        </div>
        <div className="flex justify-between border-t px-5 py-3">
          <Button variant="ghost" size="sm" onClick={onBack}>
            <ArrowLeft /> Another file
          </Button>
          <Button size="sm" disabled={mapping.price === undefined || !hasMatchKey} onClick={onNext}>
            Review changes <ArrowRight />
          </Button>
        </div>
      </Panel>
      <Panel title="The file" description="First rows, as they came in">
        <div className="overflow-x-auto">
          <table className="w-full text-[12.5px]">
            <thead>
              <tr className="border-b">
                {parsed.headers.map((h, i) => {
                  const field = (Object.entries(mapping) as [ImportField, number][]).find(([, idx]) => idx === i)?.[0]
                  return (
                    <th key={i} className="px-3 py-2 text-left font-medium whitespace-nowrap first:pl-5">
                      <span className="block">{h}</span>
                      <span className={cn('block text-[11px] font-normal', field ? 'text-brand' : 'text-muted-foreground')}>
                        {field ? IMPORT_FIELDS.find((f) => f.field === field)!.label : 'ignored'}
                      </span>
                    </th>
                  )
                })}
              </tr>
            </thead>
            <tbody>
              {parsed.rows.slice(0, 8).map((row, r) => (
                <tr key={r} className="border-b last:border-0">
                  {row.map((cell, c) => (
                    <td key={c} className={cn('px-3 py-1.5 whitespace-nowrap first:pl-5', Object.values(mapping).includes(c) ? '' : 'text-muted-foreground')}>
                      {cell}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Panel>
    </div>
  )
}

const STATUS_LABEL = { update: 'Price change', unchanged: 'Same price', unmatched: 'Not matched', error: 'Problem' } as const

function ReviewStep({
  preview,
  loading,
  error,
  skipped,
  toggle,
  setOverride,
  count,
  onBack,
  onApply,
  applying,
  currency,
}: {
  parsed: Parsed
  preview: Awaited<ReturnType<typeof previewPriceImportFn>> | undefined
  loading: boolean
  error: unknown
  skipped: Set<number>
  toggle: (row: number) => void
  setOverride: (row: number, id: string | null) => void
  count: number
  onBack: () => void
  onApply: () => void
  applying: boolean
  currency: Currency
}) {
  const counts = useMemo(() => {
    const c = { update: 0, unchanged: 0, unmatched: 0, error: 0 }
    for (const r of preview?.rows ?? []) c[r.status]++
    return c
  }, [preview])

  if (error) return <Panel><EmptyState title="Couldn’t read the file">{error instanceof Error ? error.message : ''}</EmptyState></Panel>
  if (!preview) return <Panel><EmptyState icon={<Loader2 className="size-5 animate-spin" />} title="Matching rows to your ingredients…" /></Panel>

  return (
    <div className="grid gap-6 xl:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
      <Panel
        title="Rows in the file"
        description={`${counts.update} price changes · ${counts.unchanged} the same · ${counts.unmatched} not matched · ${counts.error} with problems`}
        actions={loading && <Loader2 className="size-4 animate-spin text-muted-foreground" />}
      >
        <div className="overflow-x-auto">
          <table className="w-full text-[13px]">
            <thead>
              <tr className="border-b text-left text-xs text-muted-foreground">
                <th className="w-10 py-2 pl-5" />
                <th className="py-2 font-medium">In the file</th>
                <th className="py-2 font-medium">Your ingredient</th>
                <th className="py-2 text-right font-medium">Pack price</th>
                <th className="py-2 pr-5 text-right font-medium">Per unit</th>
              </tr>
            </thead>
            <tbody>
              {preview.rows.map((r) => (
                <tr key={r.rowIndex} className={cn('border-b align-top last:border-0', r.status !== 'update' && 'text-muted-foreground')}>
                  <td className="py-2.5 pl-5">
                    {r.status === 'update' ? (
                      <Checkbox checked={!skipped.has(r.rowIndex)} onCheckedChange={() => toggle(r.rowIndex)} aria-label={`Apply row ${r.rowIndex + 1}`} />
                    ) : r.status === 'unchanged' ? (
                      <Minus className="size-4" aria-label={STATUS_LABEL.unchanged} />
                    ) : (
                      <CircleAlert className={cn('size-4', r.status === 'error' && 'text-destructive')} aria-label={STATUS_LABEL[r.status]} />
                    )}
                  </td>
                  <td className="py-2.5 pr-3">
                    <span className="block text-foreground">{r.name || r.sku || `Row ${r.rowIndex + 1}`}</span>
                    <span className="num block text-xs">
                      {[r.sku, r.packText].filter(Boolean).join(' · ')}
                    </span>
                  </td>
                  <td className="py-1.5 pr-3">
                    <Select value={r.ingredientId ?? 'none'} onValueChange={(v) => setOverride(r.rowIndex, v === 'none' ? null : v)}>
                      <SelectTrigger size="sm" className={cn('w-52', !r.ingredientId && 'text-muted-foreground')}>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="none">Skip this row</SelectItem>
                        {preview.ingredients.map((i) => (
                          <SelectItem key={i.id} value={i.id}>
                            {i.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    {r.message && <span className={cn('mt-1 block text-xs', r.status === 'error' ? 'text-destructive' : 'text-muted-foreground')}>{r.message}</span>}
                    {r.matchedBy === 'sku' && <span className="mt-1 block text-xs text-muted-foreground">Matched by item code</span>}
                  </td>
                  <td className="num py-2.5 text-right whitespace-nowrap">
                    {r.newPurchase && r.oldPurchase ? (
                      <>
                        <span className="block text-foreground">{formatMoney(r.newPurchase.priceCents, currency)}</span>
                        <span className="block text-xs">was {formatMoney(r.oldPurchase.priceCents, currency)}</span>
                        {formatPack(r.newPurchase.packCount, r.newPurchase.packSize, r.newPurchase.packUnit) !==
                          formatPack(r.oldPurchase.packCount, r.oldPurchase.packSize, r.oldPurchase.packUnit) && (
                          <span className="block text-xs">pack now {formatPack(r.newPurchase.packCount, r.newPurchase.packSize, r.newPurchase.packUnit)}</span>
                        )}
                      </>
                    ) : parseMoney(r.priceText) !== null ? (
                      formatMoney(parseMoney(r.priceText)!, currency)
                    ) : (
                      r.priceText
                    )}
                  </td>
                  <td className={cn('num py-2.5 pr-5 text-right', r.status === 'update' && (r.changePct ?? 0) > 0 && 'text-destructive', r.status === 'update' && (r.changePct ?? 0) < 0 && 'text-money')}>
                    {r.changePct === null || r.status !== 'update' ? '—' : formatSignedPercent(r.changePct)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="flex items-center justify-between gap-3 border-t px-5 py-3">
          <Button variant="ghost" size="sm" onClick={onBack}>
            <ArrowLeft /> Columns
          </Button>
          <Button size="sm" onClick={onApply} disabled={count === 0 || applying}>
            {applying && <Loader2 className="animate-spin" />}
            Apply {plural(count, 'price change')}
          </Button>
        </div>
      </Panel>

      <Panel
        title="Dishes this affects"
        description={preview.showMoney ? 'Cost per plate before and after, with new margins.' : 'Cost per plate before and after.'}
        className="xl:sticky xl:top-6 xl:self-start"
        bodyClassName="divide-y"
      >
        {preview.affected.length === 0 ? (
          <EmptyState icon={<CircleCheck className="size-5" />} title="No dish costs more">The ticked changes don’t raise any dish by half a cent or more.</EmptyState>
        ) : (
          preview.affected.map((d) => (
            <div key={d.recipeId} className="flex items-center gap-3 px-5 py-2.5 text-[13px]">
              <span className="min-w-0 flex-1">
                <span className="block truncate font-medium">{d.name}</span>
                <span className="num block text-xs text-muted-foreground">
                  {formatMoney(d.costBefore, currency)} → {formatMoney(d.costAfter, currency)} ({formatSignedPercent(d.costAfter / d.costBefore - 1)})
                </span>
              </span>
              {preview.showMoney && d.marginAfter !== null && (
                <span className="num text-right text-xs">
                  <span className="block text-money">{formatMoney(d.marginAfter, currency)}</span>
                  <span className="block text-muted-foreground">margin</span>
                </span>
              )}
              {d.overTargetAfter && <OverTargetBadge />}
            </div>
          ))
        )}
      </Panel>
    </div>
  )
}

function DoneStep({ result, currency, onAgain }: { result: Applied; currency: Currency; onAgain: () => void }) {
  return (
    <Panel>
      <div className="flex flex-col items-center gap-2 px-6 pt-10 pb-6 text-center">
        <span className="grid size-11 place-items-center rounded-full bg-money-soft text-money">
          <CircleCheck className="size-5" />
        </span>
        <h2 className="text-lg font-semibold">{plural(result.updated, 'price')} updated</h2>
        <p className="max-w-md text-[13.5px] text-muted-foreground">
          Every recipe was recalculated. {result.drops.length ? `${plural(result.drops.length, 'dish', 'dishes')} now cost more to make:` : 'No dish costs more to make.'}
        </p>
      </div>
      {result.drops.length > 0 && (
        <ul className="mx-auto mb-6 max-w-2xl divide-y rounded-lg border">
          {result.drops.map((d) => (
            <li key={d.recipeId} className="flex items-center gap-3 px-4 py-2.5 text-[13px]">
              <Link to="/recipes/$id" params={{ id: d.recipeId }} className="min-w-0 flex-1 truncate font-medium hover:underline">
                {d.name}
              </Link>
              <span className="num text-muted-foreground">
                {formatMoney(d.costBefore, currency)} → {formatMoney(d.costAfter, currency)}
              </span>
              {result.showMoney && d.marginBefore !== null && d.marginAfter !== null && (
                <span className="num w-36 text-right text-xs text-muted-foreground">
                  margin {formatMoney(d.marginBefore, currency)} → <span className="text-money">{formatMoney(d.marginAfter, currency)}</span>
                </span>
              )}
              {d.overTargetAfter && <OverTargetBadge />}
            </li>
          ))}
        </ul>
      )}
      <div className="flex justify-center gap-2 border-t px-5 py-3">
        <Button variant="outline" size="sm" onClick={onAgain}>
          Import another file
        </Button>
        {result.showMoney ? (
          <Button asChild size="sm">
            <Link to="/menu">
              Review menu prices <ArrowRight />
            </Link>
          </Button>
        ) : (
          <Button asChild size="sm">
            <Link to="/recipes">
              Recipes <ArrowRight />
            </Link>
          </Button>
        )}
      </div>
    </Panel>
  )
}
