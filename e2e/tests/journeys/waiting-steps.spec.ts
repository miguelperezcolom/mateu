import { test, expect, Page } from '@playwright/test';
import { posts } from './_support';

/** A button whose steps wait for a server action (JWaitingSteps, /j/waiting-steps). */

const box = (page: Page, name: string) => page.getByLabel(name, { exact: true }).first()
const go = (page: Page) => page.getByRole('button', { name: 'Save and continue', exact: true })
const ran = (sent: { body: string }[], action: string) => sent.filter(s => s.body.includes(`"actionId":"${action}"`)).length

async function open(page: Page) {
  await page.goto('/j/waiting-steps')
  await expect(go(page)).toBeVisible()
  return posts(page)
}

test('saved, the next step reads what the answer left: nothing pending, it goes on', async ({ page }) => {
  await open(page)
  await box(page, 'Customer').fill('Ada')
  await go(page).click()
  await expect(page).toHaveURL(/\/fluent-counter$/)
})

test('saved with something pending, only the step whose condition holds runs; a second click sends nothing', async ({ page }) => {
  const sent = await open(page)
  await box(page, 'Customer').fill('Ada')
  await box(page, 'Lines').fill('2')
  await go(page).dblclick()
  await expect.poll(() => ran(sent, 'stillPending')).toBe(1)
  expect(ran(sent, 'save')).toBe(1)
  expect(ran(sent, 'refused')).toBe(0)
  expect(ran(sent, 'saveAndContinue')).toBe(0)
  await expect(page).toHaveURL(/\/j\/waiting-steps$/)
})

test('refused, the steps for an error run once and the page stays', async ({ page }) => {
  const sent = await open(page)
  await go(page).click()
  await expect(page.getByText('Who is the customer?').first()).toBeVisible()
  await expect.poll(() => ran(sent, 'refused')).toBe(1)
  expect(ran(sent, 'stillPending')).toBe(0)
  await expect(page).toHaveURL(/\/j\/waiting-steps$/)
})
