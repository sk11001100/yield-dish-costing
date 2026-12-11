import { createFileRoute } from '@tanstack/react-router'
import ExcelJS from 'exceljs'
import Papa from 'papaparse'
import { allergenLabel, type Allergen } from '@/core/allergens'
import { ingredientCost } from '@/core/costing'
import { centsToDecimal, roundCents } from '@/core/money'
import { can } from '@/core/permissions'
import { UNITS, baseUnitOf, type Unit } from '@/core/units'
import { computeCosts, dishChecks, loadCostingData, targetFor, toIngredientInput } from '@/server/costing-service'
import { db } from '@/server/db/client'
import { getViewer } from '@/server/session'
import { slugify } from '@/lib/format'

const today = () => new Date().toISOString().slice(0, 10)

/**
 * GET /api/export/ingredients — every ingredient with pack, price and unit cost, as CSV.
 * GET /api/export/menu — menu pricing as an Excel workbook (owner and viewer only).
 */
export const Route = createFileRoute('/api/export/$kind')({
  server: {
    handlers: {
      GET: async ({ request, params }) => {
        const viewer = await getViewer(request.headers)
        if (!viewer) return new Response('Please sign in.', { status: 401 })
        const data = await loadCostingData(db, viewer.organization.id)
        const slug = slugify(viewer.organization.name)

        if (params.kind === 'ingredients') {
          const suppliers = await db.query.suppliers.findMany({ where: (s, { eq }) => eq(s.organizationId, viewer.organization.id) })
          const supplierName = new Map(suppliers.map((s) => [s.id, s.name]))
          const rows = data.ingredientRows.map((r) => {
            const c = ingredientCost(toIngredientInput(r))
            const base = baseUnitOf(r.packUnit as Unit)
            const scale = base === 'ea' ? 1 : 1000
            return {
              Name: r.name,
              Category: r.category,
              Supplier: r.supplierId ? (supplierName.get(r.supplierId) ?? '') : '',
              'Item code': r.supplierSku ?? '',
              'Pack price': centsToDecimal(r.priceCents),
              'Packs per case': r.packCount,
              'Pack size': r.packSize,
              'Pack unit': UNITS[r.packUnit as Unit].label,
              'Yield %': r.yieldPct,
              [`Usable cost per`]: base === 'ea' ? 'each' : base === 'g' ? 'kg' : 'L',
              // Display rounding only: dollars per kg / L to the cent, per item to a hundredth of a cent.
              'Usable cost': ((c.perBaseUsable * scale) / 100).toFixed(base === 'ea' ? 4 : 2),
              'Density g/ml': r.densityGPerMl ?? '',
              'Grams each': r.gramsPerEach ?? '',
              Allergens: (r.allergens as Allergen[]).map((a) => allergenLabel(a, true)).join('; '),
            }
          })
          return new Response(`﻿${Papa.unparse(rows)}`, {
            headers: {
              'Content-Type': 'text/csv; charset=utf-8',
              'Content-Disposition': `attachment; filename="${slug}-ingredients-${today()}.csv"`,
              'Cache-Control': 'private, no-store',
            },
          })
        }

        if (params.kind === 'menu') {
          if (!can(viewer.role, 'seeMargins')) return new Response('Your role can’t see menu prices.', { status: 403 })
          const costs = computeCosts(data)
          const checks = dishChecks(data, costs)
          const wb = new ExcelJS.Workbook()
          wb.creator = 'Yield'
          wb.created = new Date()
          const ws = wb.addWorksheet('Menu pricing', { views: [{ state: 'frozen', ySplit: 1 }] })
          ws.columns = [
            { header: 'Dish', key: 'name', width: 30 },
            { header: 'Category', key: 'category', width: 14 },
            { header: 'On menu', key: 'onMenu', width: 10 },
            { header: 'Cost per portion', key: 'cost', width: 16, style: { numFmt: '"$"#,##0.00' } },
            { header: 'Menu price', key: 'price', width: 12, style: { numFmt: '"$"#,##0.00' } },
            { header: 'Food cost %', key: 'fc', width: 12, style: { numFmt: '0.0%' } },
            { header: 'Target %', key: 'target', width: 10, style: { numFmt: '0%' } },
            { header: 'Margin', key: 'margin', width: 12, style: { numFmt: '"$"#,##0.00' } },
            { header: 'Suggested price', key: 'suggested', width: 15, style: { numFmt: '"$"#,##0.00' } },
            { header: 'Over target', key: 'over', width: 12 },
            { header: 'Allergens', key: 'allergens', width: 40 },
          ]
          ws.getRow(1).font = { bold: true }
          for (const r of data.recipeRows.filter((x) => x.kind === 'dish')) {
            const c = checks.get(r.id)!
            const row = ws.addRow({
              name: r.name,
              category: r.category,
              onMenu: r.onMenu ? 'Yes' : 'No',
              cost: roundCents(c.costCents) / 100,
              price: c.priceCents === null ? null : c.priceCents / 100,
              fc: c.foodCostPct,
              target: targetFor(r, data.settings),
              margin: c.marginCents === null ? null : roundCents(c.marginCents) / 100,
              suggested: c.suggestedPriceCents === null ? null : c.suggestedPriceCents / 100,
              over: c.overTarget ? 'Yes' : '',
              allergens: costs.get(r.id)!.allergens.map((a) => allergenLabel(a, true)).join(', '),
            })
            if (c.overTarget) row.getCell('fc').font = { color: { argb: 'FFB42318' } }
          }
          const buffer = await wb.xlsx.writeBuffer()
          return new Response(buffer as ArrayBuffer, {
            headers: {
              'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
              'Content-Disposition': `attachment; filename="${slug}-menu-pricing-${today()}.xlsx"`,
              'Cache-Control': 'private, no-store',
            },
          })
        }

        return new Response('Unknown export.', { status: 404 })
      },
    },
  },
})
