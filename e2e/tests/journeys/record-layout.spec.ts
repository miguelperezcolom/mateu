import { test, expect, Page } from '@playwright/test'

/**
 * What only a real layout can prove, on Vaadin: a record's header at 1440 and 390 px, its pinned
 * line, the tones of its figures and tabs, and a board whose columns share the width.
 * Fixtures: e2e/sut/modules/sample1/.../pages/{RecordLayout,BoardLayout}.java.
 */
const box = async (page: Page, selector: string, n = 0) => (await page.locator(selector).nth(n).boundingBox())!

const openRecord = async (page: Page, width: number) => {
  await page.setViewportSize({ width, height: 700 })
  await page.goto('/layout/record')
  await expect(page.getByText('992.80 €').last()).toBeVisible({ timeout: 20000 })
}

test('the tones reach the key figure and the tab', async ({ page }) => {
  await openRecord(page, 1440)
  const colour = (n: number) => page.locator('.header-fact-value').nth(n).evaluate(e => getComputedStyle(e).color)
  expect(await colour(2)).not.toBe(await colour(0))
  await expect(page.locator('vaadin-tab').first()).toContainText('⚠')
  await expect(page.locator('vaadin-tab').nth(1)).not.toContainText('⚠')
})

test('at 390 px the figures and the actions stay on the screen', async ({ page }) => {
  await openRecord(page, 390)
  await expect(page.getByRole('button', { name: 'Add service' })).toBeVisible()
  const count = await page.locator('.header-fact').count()
  expect(count).toBe(4)
  for (let i = 0; i < count; i++) {
    const fact = await box(page, '.header-fact', i)
    expect(fact.x).toBeGreaterThanOrEqual(0)
    expect(fact.x + fact.width).toBeLessThanOrEqual(390)
  }
  const actions = await box(page, '.actions-cluster')
  expect(actions.x + actions.width).toBeLessThanOrEqual(390)
  await expect(page.getByText('⚠').first()).toBeInViewport()
})

test('the header stays as one line with its figures and actions once the page scrolls', async ({ page }) => {
  await openRecord(page, 1440)
  await page.locator('vaadin-text-field').first().hover()
  await page.mouse.wheel(0, 400)
  const header = page.locator('mateu-content-header[compact]')
  await expect(header).toBeVisible()
  const pinned = (await header.boundingBox())!
  expect(pinned.height).toBeLessThanOrEqual(56)
  expect(pinned.y).toBeGreaterThanOrEqual(0)
  await expect(page.getByRole('button', { name: 'Add service' })).toBeInViewport()
  await expect(page.locator('.header-fact').first()).toBeInViewport()
})

test('six columns of a board share the width; none is off the screen', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 700 })
  await page.goto('/layout/board')
  await expect(page.locator('mateu-kanban .column')).toHaveCount(6, { timeout: 20000 })
  const first = await box(page, 'mateu-kanban .column', 0)
  const last = await box(page, 'mateu-kanban .column', 5)
  expect(last.x + last.width).toBeLessThanOrEqual(1440)
  expect(Math.abs(first.width - last.width)).toBeLessThanOrEqual(1)
})

test('at 390 px a menu drawn as tabs leaves its icons on the screen', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 700 })
  await page.goto('/layout/app')
  await expect(page.locator('.mateu-app-header--tabs')).toBeVisible({ timeout: 20000 })
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
  const icon = (await page.locator('.mateu-app-widgets vaadin-button').last().boundingBox())!
  expect(icon.x + icon.width).toBeLessThanOrEqual(390)
})
