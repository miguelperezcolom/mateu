import { test, expect, Page } from '@playwright/test';
import { gridRows, resetFixtures } from './_support';

/**
 * A list inside a page, where it has no parent yet and where a dialog shows it: the lines of an order
 * (JLinesCrud, which answers everybody's lines when it has no order, so a list that loses its parent
 * shows them all) in the record of JOrdersCrud (/j/orders) and in a dialog of JOrderPanel
 * (/j/order-panel). The server half, walked by every backend: conformance/lists-in-tabs/page-kinds.json.
 */

test.describe.configure({ mode: 'serial' })
test.beforeEach(async ({ request }) => { await resetFixtures(request) })

const rowsOf = async (page: Page) => (await gridRows(page)).map(cells => cells.filter(Boolean).join(' | '))

/** Every request the server refused while the page was used. */
function refusals(page: Page) {
  const seen: string[] = []
  page.on('response', r => { if (r.status() >= 400) seen.push(`${r.status()} ${r.url()}`) })
  return seen
}

test('a new record shows its list empty, without errors; once saved, the list is its own', async ({ page }) => {
  const refused = refusals(page)
  await page.goto('/j/orders/new')
  await expect(page.getByRole('textbox', { name: 'Customer' })).toBeVisible()
  await expect(page.getByRole('treegrid')).toBeVisible()
  await page.waitForLoadState('networkidle')
  expect(await rowsOf(page)).toEqual([])
  await expect(page.getByText(/not allowed|not found/i)).toHaveCount(0)

  await page.getByRole('textbox', { name: 'Customer' }).fill('Eva')
  await page.getByRole('button', { name: 'Create', exact: true }).or(page.getByRole('button', { name: 'Save', exact: true })).first().click()
  await expect(page).toHaveURL(/\/j\/orders\/O-3$/)
  await expect(page.getByRole('treegrid')).toBeVisible()
  await page.waitForLoadState('networkidle')
  expect(await rowsOf(page)).toEqual([])

  await page.goto('/j/orders/O-1')
  await expect.poll(() => rowsOf(page)).toEqual(['Desk', 'Lamp'])
  expect(refused).toEqual([])
})

test('a list in a dialog shows the rows of the parent its page gave it', async ({ page }) => {
  const refused = refusals(page)
  await page.goto('/j/order-panel')
  await page.getByRole('button', { name: 'Show lines' }).click()
  await expect(page.getByRole('dialog')).toBeVisible()
  await expect.poll(() => rowsOf(page)).toEqual(['Desk', 'Lamp'])
  expect(refused).toEqual([])
})
