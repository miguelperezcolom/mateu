import { test, expect, Page } from '@playwright/test';
import { actAs } from './_support';

/** Parts and columns that load after the page (io.mateu.sample1.app.loads: a service that takes 1.5 to 4 s).
 *  The guest's part fills the name, which only a manager may change: it loads for a manager. */

const box = (page: Page, name: string) => page.getByRole('textbox', { name, exact: true })
const text = (page: Page, value: string) => page.getByText(value, { exact: true }).first()
test.beforeEach(({ context, baseURL }) => actAs(context, baseURL, 'manager'))

const SLOW = { timeout: 20_000 }

test('a page is drawn at once and each part fills in; Save works with the loaded values', async ({ page }) => {
  await page.goto('/loads')
  await expect(page.getByRole('heading', { name: 'Parts that load after the page' }).first()).toBeVisible()
  await expect(page.getByText('Allergic to nuts')).toHaveCount(0)
  await expect(box(page, 'Notes')).toHaveValue('Allergic to nuts', SLOW)
  await expect(box(page, 'Arrival')).toHaveValue('2027-01-02', SLOW)
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  await expect(text(page, 'Saved: Allergic to nuts')).toBeVisible(SLOW)
})

test('a listing shows its rows first; the columns fill in, on each page of rows', async ({ page }) => {
  await page.goto('/loads-listing')
  await expect(text(page, 'O-1')).toBeVisible()
  await expect(page.getByText('Customer C-1', { exact: true })).toHaveCount(0)
  await expect(text(page, 'City of C-1')).toBeVisible(SLOW)
  await expect(text(page, 'Customer C-1')).toBeVisible(SLOW)
  await page.getByRole('button', { name: /next page/i }).first().click()
  await expect(text(page, 'City of C-11')).toBeVisible(SLOW)
  await expect(text(page, 'Customer C-12')).toBeVisible(SLOW)
})

test('rows edited in place show their loaded column', async ({ page }) => {
  await page.goto('/loads-inline')
  await expect(text(page, 'C-1')).toBeVisible()
  await expect(text(page, 'Customer C-1')).toBeVisible(SLOW)
})

for (const where of ['/loads-crud/1/edit', '/loads-view']) {
  test(`the form of ${where} fills in the fields its part loads`, async ({ page }) => {
    await page.goto(where)
    if (where === '/loads-view') await page.getByRole('button', { name: 'Edit', exact: true }).click()
    await expect(box(page, 'Notes')).toHaveValue('Allergic to nuts', SLOW)
  })
}

test('a form in a drawer fills in too', async ({ page }) => {
  await page.goto('/loads-drawer/1/edit')
  await expect(box(page, 'Notes')).toHaveValue('Allergic to nuts', SLOW)
})

test('who may not change every field a part fills keeps the form, says so and saves nothing', async ({ page, context, baseURL }) => {
  await actAs(context, baseURL, 'clerk')
  await page.goto('/loads-crud/1/edit')
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  await expect(page.getByText(/isn't available to you, so this can't be saved/).first()).toBeVisible()
  await expect(page).toHaveURL(/\/loads-crud\/1\/edit$/)
})
