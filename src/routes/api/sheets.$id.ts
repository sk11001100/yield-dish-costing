import { createFileRoute } from '@tanstack/react-router'
import { can } from '@/core/permissions'
import { checkPrice } from '@/core/pricing'
import { computeCosts, loadCostingData, targetFor } from '@/server/costing-service'
import { db } from '@/server/db/client'
import { buildCostingSheet } from '@/server/pdf/costing-sheet'
import { getViewer } from '@/server/session'
import { slugify } from '@/lib/format'

/** GET /api/sheets/:recipeId — a one-page PDF costing sheet. Prices and margins only for roles that may see them. */
export const Route = createFileRoute('/api/sheets/$id')({
  server: {
    handlers: {
      GET: async ({ request, params }) => {
        const viewer = await getViewer(request.headers)
        if (!viewer) return new Response('Please sign in.', { status: 401 })

        const data = await loadCostingData(db, viewer.organization.id)
        const row = data.recipeRows.find((r) => r.id === params.id)
        const input = data.recipes.find((r) => r.id === params.id)
        if (!row || !input) return new Response('Recipe not found.', { status: 404 })

        const costs = computeCosts(data)
        const cost = costs.get(row.id)!
        const ingredientNames = new Map(data.ingredients.map((i) => [i.id, i.name]))
        const recipeNames = new Map(data.recipes.map((r) => [r.id, r.name]))
        const notes = await db.query.recipeLines.findMany({ where: (l, { eq }) => eq(l.recipeId, row.id), columns: { id: true, note: true } })
        const noteById = new Map(notes.map((n) => [n.id, n.note]))
        const target = targetFor(row, data.settings)

        const pdf = await buildCostingSheet({
          businessName: viewer.organization.name,
          name: row.name,
          kind: row.kind,
          category: row.category,
          description: row.description,
          method: row.method,
          yieldQty: input.yieldQty,
          yieldUnit: input.yieldUnit,
          currency: data.settings.currency,
          cost,
          lines: input.lines.map((l, i) => ({
            name: (l.kind === 'ingredient' ? ingredientNames.get(l.ingredientId) : recipeNames.get(l.recipeId)) ?? 'Unknown',
            isBatch: l.kind === 'recipe',
            qty: l.qty,
            unit: l.unit,
            note: (l.id && noteById.get(l.id)) || null,
            costCents: cost.lines[i]?.costCents ?? null,
          })),
          pricing:
            row.kind === 'dish' && can(viewer.role, 'seeMargins')
              ? { ...checkPrice(cost.perYieldUnitCents, row.menuPriceCents, target, data.settings.priceStepCents), targetPct: target }
              : null,
          printedAt: new Date(),
        })

        return new Response(pdf as BodyInit, {
          headers: {
            'Content-Type': 'application/pdf',
            'Content-Disposition': `inline; filename="${slugify(row.name)}-costing-sheet.pdf"`,
            'Cache-Control': 'private, no-store',
          },
        })
      },
    },
  },
})
