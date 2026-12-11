# Yield: dish costing for restaurants and cafés

A spreadsheet can tell you what a dish cost to make last month. It can't tell you, the morning a supplier puts up
the price of butter, which twelve dishes just got less profitable and what they should sell for now. Yield does.

Enter ingredients the way suppliers sell them ("25 lb sack, $27.20"), build recipes and batch recipes from them,
and Yield works out the true cost of every plate: after trimming loss, across any units, through sauces and
doughs used inside dishes. Set a food-cost target and every dish gets a suggested price. Import a supplier's price
list and every affected dish is recalculated before you apply it.

The demo is **Harbor Street Kitchen**, a fictional bistro: 12 dishes, 10 batch recipes, 60 ingredients from
4 suppliers, six months of price history and three months of sales.

![The recipe editor: ingredient lines on the left, the live cost ticket on the right, stamped over target](docs/screenshots/recipe-editor.webp)

## What it does

- **Ingredients as purchased.** Pack price and pack size ("6 × 1 gal, $124.00") become a cost per gram, millilitre
  or piece. Yield % turns that into the cost of the usable part (a whole salmon is about 55% usable). Density lets a
  recipe use cups of something bought by weight; weight per piece lets it count eggs bought by the dozen. The 14
  major allergens are tracked per ingredient.
- **Recipes and sub-recipes.** A dish can use batch recipes (a house Caesar dressing, a pastry dough), which can use
  other batch recipes. Any unit on any line. The editor has a live cost panel: cost per portion, food cost %,
  margin, the suggested price, where the money goes, and allergens rolled up from every level. Recipe loops are
  refused.
- **Menu pricing.** Each dish against its target (a business default, or its own: steaks often run higher). Dishes
  over target are flagged in red with the gap in points and the price that fixes them. Prices edit inline and the
  row updates at once (optimistic update, rolled back if the server refuses).
- **Supplier price import.** CSV or Excel. Columns are guessed from the headings and can be changed; rows are
  matched to ingredients by the supplier's item code, then by name, then by a similar name, and any row can be
  matched or skipped by hand. Pack text in foodservice style is understood ("6/1 GAL", "25# sack", "15 DZ",
  "1/2 gal"). The preview shows every price change per unit and every dish it affects; applying records the
  price history and the list of dishes whose margin dropped.
- **Menu engineering.** Stars, plowhorses, puzzles and dogs from sales counts (typed in or imported from a till
  report CSV) and real margins, on a matrix with advice for each group.
- **What-if.** "Beef +15%", "dairy +10%", or any ingredient by any amount, stacked. Shows which dishes are pushed over
  target and the price each would need. Nothing is saved; the scenario lives in the URL so it can be shared.
- **Costing sheets and exports.** A one-page PDF per dish (lines, share of cost, totals, pricing, allergens,
  method), the ingredient list as CSV, and menu pricing as an Excel workbook.
- **Price history.** Every price change per ingredient, from manual edits and imports, as a chart and a table.
- **Dashboard.** Sales-weighted food cost, monthly gross margin, dishes over target, the biggest price rises, and
  a line showing what today's menu would have cost at each past month's prices.
- **Team roles.** Owner, chef and viewer (below). Invitations are shared as links, so no email service is needed.
  A new sign-up gets a private copy of the sample kitchen to try things in.

## Screenshots

| | |
|---|---|
| ![Dashboard](docs/screenshots/dashboard.webp) | ![Menu pricing](docs/screenshots/menu-pricing.webp) |
| **Dashboard.** Food cost against target, the monthly trend, and the dishes to reprice first. | **Menu pricing.** Every dish against its target, with the suggested price; prices edit inline. |
| ![Supplier price import](docs/screenshots/price-import.webp) | ![What-if](docs/screenshots/what-if.webp) |
| **Price import.** Rows matched to ingredients, each price change, and every dish it affects. | **What-if.** "Beef +15%": which dishes are pushed over target and the price that fixes them. |
| ![Menu engineering](docs/screenshots/menu-engineering.webp) | ![Recipes](docs/screenshots/recipes.webp) |
| **Menu engineering.** Stars, plowhorses, puzzles and dogs from sales and real margins. | **Recipes.** The menu as cards, with cost per portion, food cost and allergens. |

![Landing page](docs/screenshots/landing.webp)

## Roles

| | Owner | Chef | Viewer |
|---|---|---|---|
| Ingredients, recipes, costs | edit | edit | read |
| Supplier price import | yes | yes | no |
| Menu prices, margins, food cost %, menu engineering, what-if | edit | **never shown** | read |
| Team and settings | edit | read | read |

The rules live in one file (`src/core/permissions.ts`). The server checks them on every request and strips prices
and margins from what it sends a chef (the recipe list, the editor, the import preview, the PDF); the UI uses the
same rules only to hide controls.

## How costs are worked out

All of this is plain TypeScript in `src/core`, with no framework code, and covered by tests.

1. **Units** (`units.ts`). Every quantity becomes grams, millilitres or pieces. Crossing between them needs a
   density or a weight per piece; when one is missing the line says exactly what to add instead of guessing.
2. **Ingredient cost** (`costing.ts`). Pack price ÷ (packs × size) = cost per base unit as purchased; ÷ yield % =
   cost per usable unit. Recipe quantities are usable amounts.
3. **Recipe cost**. Lines are costed and summed. A batch recipe's cost per gram (or ml, or piece) is its total ÷
   its yield, and dishes use it like an ingredient. Results are memoized, so each batch recipe is costed once per
   pass, and a path stack catches loops.
4. **Pricing** (`pricing.ts`). Food cost % = cost ÷ price. Suggested price = cost ÷ target, rounded **up** to the
   business's price step (default $0.50).
5. **Menu engineering** (`menu-engineering.ts`), Kasavana & Smith: popular = at least 70% of an equal share of
   plates sold; profitable = margin at least the sales-weighted average margin.

**Money.** Stored prices are integer cents; quantities are Postgres `numeric`. Calculated costs (a fraction of a
cent per gram) stay unrounded while calculating and are rounded once, for display or export, by `roundCents`
(half away from zero). Typed and imported prices are parsed from text to cents without passing through a float.
All rounding rules are in `src/core/money.ts`.

The recipe editor runs the same costing code in the browser, so the live cost panel and the server always agree.

## Design

The look is taken from the pass, where kitchen tickets come off the printer. Costs are printed on thermal-paper
tickets with punched edges and a barcode. Dishes over target get a red rubber stamp ("OVER TARGET, +6.1 pts"),
and dishes that hit it get a green one. Headlines and big numbers use heavy, condensed capitals (Archivo at 62%
width); every figure uses a monospaced font with tabular digits. The colours are charcoal, paper cream, tomato red
for the brand, and basil green for money and "on target". The logo is a torn-off order ticket with a Y punched
through it.

Motion follows the same idea and stays out of the way:
- tickets print line by line;
- stamps land once a dish is priced;
- digits roll like a mechanical counter when a cost changes as you type;
- on the landing page, a supplier price change travels through ingredients and batch recipes to every dish.

All of it switches off when the system asks for reduced motion.

## Technology

| Layer | Choice |
|---|---|
| Framework | TanStack Start 1.170 (React 19, TypeScript, TanStack Router), server functions and server routes |
| Data fetching | TanStack Query 5, with optimistic updates for menu prices and team roles |
| Tables and forms | TanStack Table 8, TanStack Form 1 + Zod 4 (the same schemas on client and server) |
| UI | shadcn/ui (Radix) + Tailwind CSS 4, Archivo (variable width) and JetBrains Mono (tabular figures for numbers), Recharts |
| Database | PostgreSQL via PGlite 0.6 (Postgres compiled to WebAssembly, running in the server process and saved to `./data`), Drizzle ORM 0.45 with SQL migrations |
| Auth | Better Auth 1.7: email and password, sessions in the database, organization plugin with owner / chef / viewer roles |
| Files | Papa Parse (CSV), ExcelJS (Excel in and out), pdf-lib (costing sheets) |
| Tests | Vitest (also runs under `bun test`) for the cost math; Playwright with the installed Chrome for the browser |
| Runtime | Bun for installs and scripts; everything also runs on Node.js 24 with npm |

Nothing paid and no outside services: the database, auth and file handling all run locally.

## Running it

Requires [Bun](https://bun.sh) or Node.js 24.

```bash
bun install          # or: npm install
bun run dev          # or: npm run dev
```

Open http://127.0.0.1:3200 and press one of the demo accounts on the sign-in page (owner, chef or viewer;
password `yield-demo-2026`). The database is created on first start in `data/pglite` and filled with the demo
kitchen; migrations in `drizzle/` are applied automatically.

```bash
bun run test         # cost math, units, pricing, import parsing (Vitest)
bun test             # the same tests on Bun's test runner
bun run test:e2e     # 12 browser tests in Chrome, on port 3201 with a separate, fresh database
bun run typecheck
bun run build        # production build; `bun run start` serves it on port 3200
bun run db:reset     # delete the local database (stop the server first); it is recreated on next start
bun run db:generate  # write a new SQL migration after changing src/server/db/schema.ts
bun run images       # make compressed WebP copies of new photos in images/
```

Sample supplier price lists to try the import with are on the import page, and in `public/samples/`.

## Photos

The 13 photos (a chef for the landing page and one per dish) were made from the prompts in
[docs/image-prompts.md](docs/image-prompts.md). The full-size originals live in `images/` at the project root and
are not committed. `bun run images` makes a compressed WebP copy of each one in `src/assets/images/` using the
installed Chrome (32 MB of PNG became 2.5 MB), and only those copies are committed. A dish without a photo shows a
plain placeholder.

## Project layout

```
src/core          cost math, units, money, pricing, menu engineering, what-if, import parsing, roles, schemas (+ tests)
src/server        database (schema, migrations runner, seed), auth, costing service, PDF builder
src/functions     server functions called by the screens
src/routes        screens (TanStack Router file routes) and server routes (/api/auth, /api/sheets, /api/export)
src/components    shared UI, including shadcn/ui components in components/ui
drizzle/          SQL migrations
e2e/              Playwright browser tests
public/samples/   sample supplier price lists (CSV and Excel)
docs/             photo prompts and the screenshots in this README
```

## Notes

- PGlite runs Postgres inside the app's own process, so it is one server process per data folder. That suits a
  single restaurant or a demo; a group of restaurants would point Drizzle at a regular PostgreSQL server instead
  (the schema and queries don't change).
- Better Auth limits sign-in attempts per client. Running locally without a proxy, it can't see the client's IP,
  so the limit is shared by everyone using that server. Behind a proxy, set the trusted IP header.
- Invitations are links the owner copies and sends; there is no email delivery.
- Sales counts are monthly totals per dish, typed in or imported from a CSV. There is no live point-of-sale link.
