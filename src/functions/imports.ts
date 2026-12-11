import { createServerFn } from '@tanstack/react-start'
import { and, desc, eq } from 'drizzle-orm'
import ExcelJS from 'exceljs'
import Papa from 'papaparse'
import { can } from '@/core/permissions'
import { guessMapping, previewImport, type ImportableIngredient, type PreviewRow } from '@/core/price-import'
import { importApplySchema, importPreviewSchema } from '@/core/schemas'
import type { Unit } from '@/core/units'
import { loadCostingData, marginDrops, toIngredientInput } from '@/server/costing-service'
import { db } from '@/server/db/client'
import { ingredientPrices, ingredients, priceImports, suppliers, user } from '@/server/db/schema'
import { HttpError, requirePermission } from '@/server/session'
import { authed } from './middleware'

const MAX_BYTES = 2 * 1024 * 1024

async function readTable(file: File): Promise<string[][]> {
  const name = file.name.toLowerCase()
  if (name.endsWith('.xlsx')) {
    const workbook = new ExcelJS.Workbook()
    await workbook.xlsx.load(await file.arrayBuffer())
    const sheet = workbook.worksheets.find((ws) => ws.actualRowCount > 0)
    if (!sheet) return []
    const rows: string[][] = []
    sheet.eachRow({ includeEmpty: false }, (row) => {
      const cells: string[] = []
      for (let c = 1; c <= sheet.actualColumnCount; c++) {
        const cell = row.getCell(c)
        const v = cell.value
        // Numbers keep full precision; everything else uses the text Excel would show.
        cells.push(typeof v === 'number' ? String(v) : (cell.text ?? '').trim())
      }
      rows.push(cells)
    })
    return rows
  }
  if (name.endsWith('.csv') || name.endsWith('.txt') || file.type === 'text/csv') {
    const parsed = Papa.parse<string[]>(await file.text(), { skipEmptyLines: 'greedy' })
    return parsed.data.map((r) => r.map((c) => String(c ?? '').trim()))
  }
  throw new HttpError(400, 'Upload a .csv or .xlsx file.')
}

/** Reads an uploaded supplier price list and guesses its columns and supplier. */
export const parsePriceFileFn = createServerFn({ method: 'POST' })
  .middleware([authed])
  .validator((input: unknown) => {
    if (!(input instanceof FormData)) throw new HttpError(400, 'Expected a file upload.')
    const file = input.get('file')
    if (!(file instanceof File)) throw new HttpError(400, 'Choose a file to upload.')
    if (file.size > MAX_BYTES) throw new HttpError(400, 'That file is over 2 MB. Price lists are usually much smaller.')
    return file
  })
  .handler(async ({ data: file, context: { viewer } }) => {
    requirePermission(viewer, 'importPrices')
    const table = (await readTable(file)).slice(0, 5001)
    // The header is the first row with at least two filled cells (some files start with a title line).
    const headerIndex = table.findIndex((r) => r.filter(Boolean).length >= 2)
    if (headerIndex < 0) throw new HttpError(400, 'The file looks empty.')
    const headers = table[headerIndex].map((h, i) => h || `Column ${i + 1}`)
    const rows = table.slice(headerIndex + 1).map((r) => headers.map((_, i) => (r[i] ?? '').slice(0, 500)))

    // Guess the supplier from the item codes it contains.
    const mapping = guessMapping(headers)
    const orgId = viewer.organization.id
    const ings = await db
      .select({ supplierId: ingredients.supplierId, sku: ingredients.supplierSku })
      .from(ingredients)
      .where(eq(ingredients.organizationId, orgId))
    let supplierGuess: string | null = null
    if (mapping.sku !== undefined) {
      const skus = new Set(rows.map((r) => r[mapping.sku!]?.toLowerCase()).filter(Boolean))
      const hits = new Map<string, number>()
      for (const i of ings) if (i.supplierId && i.sku && skus.has(i.sku.toLowerCase())) hits.set(i.supplierId, (hits.get(i.supplierId) ?? 0) + 1)
      supplierGuess = [...hits.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null
    }
    return { fileName: file.name, headers, rows, mapping, supplierGuess }
  })

async function importables(orgId: string): Promise<ImportableIngredient[]> {
  const rows = await db.select().from(ingredients).where(eq(ingredients.organizationId, orgId))
  return rows.map((r) => ({
    id: r.id,
    name: r.name,
    supplierSku: r.supplierSku,
    supplierId: r.supplierId,
    yieldPct: r.yieldPct,
    purchase: { priceCents: r.priceCents, packCount: r.packCount, packSize: r.packSize, packUnit: r.packUnit as Unit },
  }))
}

function overridesByIndex(overrides: Record<string, string | null>): Record<number, string | null> {
  return Object.fromEntries(Object.entries(overrides).map(([k, v]) => [Number(k), v]))
}

/** Matches rows to ingredients and shows what would change, including the effect on dishes. */
export const previewPriceImportFn = createServerFn({ method: 'POST' })
  .middleware([authed])
  .validator(importPreviewSchema)
  .handler(async ({ data, context: { viewer } }) => {
    requirePermission(viewer, 'importPrices')
    if (data.mapping.price === undefined) throw new HttpError(400, 'Choose which column holds the price.')
    const orgId = viewer.organization.id
    const list = await importables(orgId)
    const preview = previewImport(data.rows, data.mapping, list, data.supplierId, overridesByIndex(data.overrides))
    const names = new Map(list.map((i) => [i.id, i.name]))

    const costing = await loadCostingData(db, orgId)
    const after = preview
      .filter((p) => p.status === 'update' && p.newPurchase)
      .map((p) => {
        const row = costing.ingredientRows.find((r) => r.id === p.ingredientId)!
        return toIngredientInput({ ...row, ...p.newPurchase! })
      })
    const drops = marginDrops(costing, after)
    const showMoney = can(viewer.role, 'seeMargins')

    return {
      rows: preview.map((p) => ({ ...p, ingredientName: p.ingredientId ? (names.get(p.ingredientId) ?? null) : null })),
      // A chef sees which dishes cost more, but not prices or margins.
      affected: drops.map((d) => (showMoney ? d : { ...d, marginBefore: null, marginAfter: null, overTargetAfter: false })),
      ingredients: list.map((i) => ({ id: i.id, name: i.name })).sort((a, b) => a.name.localeCompare(b.name)),
      currency: costing.settings.currency,
      showMoney,
    }
  })

export type PreviewResult = Awaited<ReturnType<typeof previewPriceImportFn>>
export type PreviewRowWithName = PreviewRow & { ingredientName: string | null }

export const applyPriceImportFn = createServerFn({ method: 'POST' })
  .middleware([authed])
  .validator(importApplySchema)
  .handler(async ({ data, context: { viewer } }) => {
    requirePermission(viewer, 'importPrices')
    const orgId = viewer.organization.id
    // Recompute on the server; the browser only says which rows to apply.
    const list = await importables(orgId)
    const chosen = new Set(data.apply)
    const preview = previewImport(data.rows, data.mapping, list, data.supplierId, overridesByIndex(data.overrides)).filter(
      (p) => p.status === 'update' && p.newPurchase && chosen.has(p.rowIndex),
    )
    // If the same ingredient appears twice, the last row wins.
    const byIngredient = new Map(preview.map((p) => [p.ingredientId!, p.newPurchase!]))
    if (byIngredient.size === 0) throw new HttpError(400, 'Nothing to update. Tick at least one changed price.')

    const costing = await loadCostingData(db, orgId)
    const after = [...byIngredient.entries()].map(([id, purchase]) => {
      const row = costing.ingredientRows.find((r) => r.id === id)!
      return toIngredientInput({ ...row, ...purchase })
    })
    const drops = marginDrops(costing, after)
    const now = new Date()

    const importId = await db.transaction(async (tx) => {
      const [imp] = await tx
        .insert(priceImports)
        .values({
          organizationId: orgId,
          supplierId: data.supplierId,
          fileName: data.fileName,
          rowCount: data.rows.length,
          updatedCount: byIngredient.size,
          marginDrops: drops,
          createdBy: viewer.user.id,
          createdAt: now,
        })
        .returning({ id: priceImports.id })
      for (const [id, p] of byIngredient) {
        await tx
          .update(ingredients)
          .set({ priceCents: p.priceCents, packCount: p.packCount, packSize: p.packSize, packUnit: p.packUnit })
          .where(and(eq(ingredients.id, id), eq(ingredients.organizationId, orgId)))
        await tx.insert(ingredientPrices).values({
          organizationId: orgId,
          ingredientId: id,
          supplierId: data.supplierId,
          ...p,
          source: 'import',
          importId: imp.id,
          effectiveAt: now,
          createdBy: viewer.user.id,
        })
      }
      return imp.id
    })

    const showMoney = can(viewer.role, 'seeMargins')
    return {
      importId,
      updated: byIngredient.size,
      drops: drops.map((d) => (showMoney ? d : { ...d, marginBefore: null, marginAfter: null, overTargetAfter: false })),
      showMoney,
    }
  })

export const listImportsFn = createServerFn({ method: 'GET' })
  .middleware([authed])
  .handler(async ({ context: { viewer } }) => {
    const orgId = viewer.organization.id
    const rows = await db
      .select({
        id: priceImports.id,
        fileName: priceImports.fileName,
        rowCount: priceImports.rowCount,
        updatedCount: priceImports.updatedCount,
        marginDrops: priceImports.marginDrops,
        createdAt: priceImports.createdAt,
        supplierName: suppliers.name,
        byName: user.name,
      })
      .from(priceImports)
      .leftJoin(suppliers, eq(priceImports.supplierId, suppliers.id))
      .leftJoin(user, eq(priceImports.createdBy, user.id))
      .where(eq(priceImports.organizationId, orgId))
      .orderBy(desc(priceImports.createdAt))
      .limit(20)
    const supplierRows = await db
      .select({ id: suppliers.id, name: suppliers.name })
      .from(suppliers)
      .where(eq(suppliers.organizationId, orgId))
    const showMoney = can(viewer.role, 'seeMargins')
    return {
      imports: rows.map((r) => ({
        ...r,
        marginDrops: r.marginDrops.map((d) => (showMoney ? d : { ...d, marginBefore: null, marginAfter: null, overTargetAfter: false })),
      })),
      suppliers: supplierRows.sort((a, b) => a.name.localeCompare(b.name)),
      showMoney,
    }
  })
