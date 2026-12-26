import { test, expect, Page } from '@playwright/test';
import { resetFixtures } from './_support';

/** An object inside an existing row, edited in the form of the row (JRowObject, /j/row-object; #1675). */

test.beforeEach(async ({ request }) => { await resetFixtures(request) })

const box = (page: Page, name: string) => page.getByRole('textbox', { name, exact: true })
const ROWS = ['Desk', 'Lamp']

async function openRow(page: Page, concept: string) {
  await page.goto('/j/row-object')
  await page.getByRole('button', { name: 'Edit', exact: true }).nth(ROWS.indexOf(concept)).click()
  await expect(box(page, 'Concept')).toHaveValue(concept)
}

test('the row form shows the object, and what is changed in it is there when the row is opened again', async ({ page }) => {
  await openRow(page, 'Lamp')
  await expect(box(page, 'Street')).toHaveValue('Harbour Road 2')
  await expect(box(page, 'City')).toHaveValue('Inca')

  await box(page, 'City').fill('Alcudia')
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  await page.getByRole('button', { name: 'Store', exact: true }).click()
  await expect(page.getByText('Stored', { exact: true }).first()).toBeVisible()

  await openRow(page, 'Lamp')
  await expect(box(page, 'City')).toHaveValue('Alcudia')
  await expect(box(page, 'Street')).toHaveValue('Harbour Road 2')
  // the other row stays as it was
  await openRow(page, 'Desk')
  await expect(box(page, 'City')).toHaveValue('Palma')
})
