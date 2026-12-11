import { expect, test, type Page } from '@playwright/test'

// Browser tests against a fresh copy of the Harbor Street Kitchen demo (see scripts/e2e-server.mjs).
// They run in order and share one database, so later tests see what earlier ones changed.

const PASSWORD = 'yield-demo-2026'

/** Waits until React has hydrated, so typing and clicking reach the app rather than the server HTML. */
async function ready(page: Page) {
  await page.locator('html[data-hydrated]').waitFor({ timeout: 60_000 })
}

async function open(page: Page, url: string) {
  await page.goto(url)
  await ready(page)
}

async function signIn(page: Page, role: 'owner' | 'chef' | 'viewer') {
  await open(page, '/sign-in')
  await page.getByLabel('Email').fill(`${role}@harborstreet.demo`)
  await page.getByLabel('Password').fill(PASSWORD)
  await page.getByRole('button', { name: 'Sign in', exact: true }).click()
  await expect(page).toHaveURL(/\/dashboard$/)
}

test.describe.configure({ mode: 'serial' })

test('signed-out visitors are sent to sign in, and a wrong password is refused', async ({ page }) => {
  await open(page, '/menu')
  await expect(page).toHaveURL(/\/sign-in\?redirect=%2Fmenu/)
  await page.getByLabel('Email').fill('owner@harborstreet.demo')
  await page.getByLabel('Password').fill('not-the-password')
  await page.getByRole('button', { name: 'Sign in', exact: true }).click()
  await expect(page.getByRole('alert')).toContainText('don’t match')
})

test('owner dashboard shows food cost, margin and dishes over target', async ({ page }) => {
  await signIn(page, 'owner')
  await expect(page.getByRole('heading', { name: /Maya/ })).toBeVisible()
  await expect(page.getByText('Menu food cost', { exact: true })).toBeVisible()
  await expect(page.getByText('29.8%').first()).toBeVisible()
  await expect(page.getByText('Dishes over target')).toBeVisible()
  await expect(page.getByText('Needs attention')).toBeVisible()
  await expect(page.getByText('Braised short rib').first()).toBeVisible()
})

test('recipe editor costs lines live, including batch recipes', async ({ page }) => {
  await signIn(page, 'owner')
  await open(page, '/recipes')
  await page.getByRole('link', { name: /Braised short rib/ }).first().click()
  await expect(page.getByRole('textbox', { name: 'Recipe name' })).toHaveValue('Braised short rib')
  const panel = page.locator('aside')
  await expect(panel.getByText('$12.98')).toBeVisible()
  await expect(panel.getByText('36.1%')).toBeVisible()

  // Halve the short rib: the cost panel updates before saving.
  const qty = page.getByRole('textbox', { name: 'Quantity' }).first()
  await qty.fill('150')
  await expect(panel.getByText('$7.59')).toBeVisible()
  await expect(panel.getByText('On target')).toBeVisible()

  // Put it back; nothing to save.
  await qty.fill('300')
  await expect(panel.getByText('$12.98')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Saved' })).toBeDisabled()
})

test('editing a menu price updates food cost and margin at once', async ({ page }) => {
  await signIn(page, 'owner')
  await open(page, '/menu')
  const row = page.getByRole('row', { name: /Steamed PEI mussels/ })
  await expect(row.getByText('31.0%')).toBeVisible()
  const input = row.getByRole('textbox', { name: /Menu price for Steamed PEI mussels/ })
  await input.fill('20.00')
  await input.press('Enter')
  await expect(row.getByText('29.4%')).toBeVisible()
  await expect(page.getByText('Price saved.')).toBeVisible()
  // The change is stored on the server.
  await page.reload()
  await ready(page)
  await expect(page.getByRole('row', { name: /Steamed PEI mussels/ }).getByText('29.4%')).toBeVisible()
})

test('supplier price import: map, preview, apply, and the margins that dropped', async ({ page }) => {
  await signIn(page, 'owner')
  await open(page, '/import')
  await page.getByRole('button', { name: /Cascade Foodservice/ }).click()
  await expect(page.getByText('Which column is which?')).toBeVisible()
  await page.getByRole('button', { name: /Review changes/ }).click()

  await expect(page.getByText(/price changes · /)).toBeVisible()
  // Matched by code, by similar name, and one product the kitchen doesn't stock.
  await expect(page.getByText('Matched by item code').first()).toBeVisible()
  await expect(page.getByText(/Matched by similar name: Kosher salt/)).toBeVisible()
  await expect(page.getByText('No matching ingredient')).toBeVisible()
  await expect(page.getByText('Dishes this affects')).toBeVisible()

  await page.getByRole('button', { name: /^Apply \d+ price changes$/ }).click()
  await expect(page.getByRole('heading', { name: /prices updated/ })).toBeVisible()
  await expect(page.getByText(/now cost more to make/)).toBeVisible()

  // Price history records the import.
  await open(page, '/ingredients?q=Unsalted')
  await page.getByRole('link', { name: 'Unsalted butter' }).click()
  await expect(page.getByText('$131.80').first()).toBeVisible()
  await expect(page.getByRole('cell', { name: /import/i }).first()).toBeVisible()
})

test('Excel price list from the meat supplier is read and matched', async ({ page }) => {
  await signIn(page, 'owner')
  await open(page, '/import')
  await page.getByRole('button', { name: /Bellwether Meats/ }).click()
  await expect(page.getByText(/bellwether-meats-2026-12-14\.xlsx · 5 rows/)).toBeVisible()
  await page.getByRole('button', { name: /Review changes/ }).click()
  await expect(page.getByText(/^3 price changes · 1 the same · 1 not matched/)).toBeVisible()
  await expect(page.getByText('Ribeye steak frites').first()).toBeVisible()
})

test('what-if: beef +15% pushes the burger over target', async ({ page }) => {
  await signIn(page, 'owner')
  await open(page, '/what-if')
  const row = page.getByRole('row', { name: /Harbor Street burger/ })
  await expect(row.getByText('Pushed over target')).toBeVisible()
})

test('costing sheet downloads as a PDF', async ({ page }) => {
  await signIn(page, 'owner')
  await open(page, '/recipes')
  await page.getByRole('link', { name: /Pan-roasted salmon/ }).first().click()
  const href = await page.getByRole('link', { name: 'Costing sheet' }).getAttribute('href')
  const res = await page.request.get(href!)
  expect(res.status()).toBe(200)
  expect(res.headers()['content-type']).toBe('application/pdf')
  expect((await res.body()).subarray(0, 5).toString()).toBe('%PDF-')
})

test('chef edits recipes but never sees menu prices or margins', async ({ page }) => {
  await signIn(page, 'chef')
  await expect(page.getByRole('link', { name: 'Menu pricing' })).toHaveCount(0)
  await expect(page.getByText('Menu food cost', { exact: true })).toHaveCount(0)

  await open(page, '/recipes')
  await expect(page.getByText('Food cost')).toHaveCount(0)
  await page.getByRole('link', { name: /Seared sea scallops/ }).first().click()
  await expect(page.getByText('Menu prices and margins are visible to the owner.')).toBeVisible()
  await expect(page.getByLabel('Menu price')).toHaveCount(0)

  // Server-side checks, not just hidden links.
  await open(page, '/menu')
  await expect(page.getByText(/doesn’t allow this|Something went wrong/)).toBeVisible()
  const res = await page.request.get('/api/export/menu')
  expect(res.status()).toBe(403)
})

test('viewer can read but not change anything', async ({ page }) => {
  await signIn(page, 'viewer')
  await open(page, '/menu')
  await expect(page.getByText('Average margin per plate')).toBeVisible()
  await expect(page.getByRole('textbox', { name: /Menu price for/ })).toHaveCount(0)
  await open(page, '/ingredients')
  await expect(page.getByRole('link', { name: 'New ingredient' })).toHaveCount(0)
})

test('owner invites a chef by link and the chef joins', async ({ page, browser }) => {
  await signIn(page, 'owner')
  await open(page, '/team')
  await page.getByRole('button', { name: 'Invite' }).click()
  await page.getByLabel('Email').fill('sous.chef@harborstreet.demo')
  await page.getByRole('button', { name: 'Create invitation link' }).click()
  const link = await page.locator('input[readonly]').inputValue()
  expect(link).toMatch(/\/invite\//)

  const other = await browser.newContext()
  const guest = await other.newPage()
  await open(guest, link)
  await expect(guest.getByRole('heading', { name: 'Harbor Street Kitchen' })).toBeVisible()
  await guest.getByRole('link', { name: 'Create your account' }).click()
  await guest.getByLabel('Your name').fill('Sam Ortiz')
  await guest.getByLabel('Password').fill('sous-chef-2026')
  await guest.getByRole('button', { name: 'Join the team' }).click()
  await expect(guest).toHaveURL(/\/dashboard$/)
  await expect(guest.getByText('Chef workspace')).toBeVisible()
  await other.close()
})

test('a new sign-up gets their own private copy of the sample kitchen', async ({ page }) => {
  await open(page, '/sign-up')
  await page.getByLabel('Your name').fill('Lena Brooks')
  await page.getByLabel('Restaurant or café').fill('Corner Table Café')
  await page.getByLabel('Email').fill('lena@cornertable.example')
  await page.getByLabel('Password').fill('corner-table-2026')
  await page.getByRole('button', { name: 'Create account' }).click()
  await expect(page).toHaveURL(/\/dashboard$/, { timeout: 30_000 })
  await expect(page.getByText('Corner Table Café').first()).toBeVisible()
  // Not the demo kitchen's team.
  await open(page, '/team')
  await expect(page.getByText('Maya Torres')).toHaveCount(0)
})
