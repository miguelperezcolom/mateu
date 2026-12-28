// Verify the matrix deep link, source tabs and the contract viewer in a real browser.
import { createRequire } from 'node:module'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import assert from 'node:assert/strict'
const require = createRequire(resolve(process.env.PLAYWRIGHT_FROM ||
  fileURLToPath(new URL('../../../e2e/', import.meta.url)), 'package.json'))
const { chromium } = require('playwright')
const base = process.env.EXPLORER_URL || 'http://localhost:8640'
const browser = await chromium.launch()
try {
  const page = await browser.newPage()
  page.setDefaultTimeout(12000)
  page.on('pageerror', e => console.error(e.message.slice(0, 170)))
  await page.goto(base + '/gallery/tpl-welcome')
  await page.getByText('Hotel Miramar', { exact: false }).first().waitFor()
  await page.getByRole('button', { name: 'View code', exact: true }).click()
  const pane = page.getByRole('dialog', { name: 'Gallery source' })
  for (const language of ['YAML', 'Java', 'C#', 'TypeScript', 'Python', 'Rust']) {
    await pane.getByLabel('Source language').selectOption(language)
    const source = await pane.locator('pre').textContent()
    assert.ok(source.includes('Welcome page'))
    if (language !== 'YAML') assert.ok(source.includes('/gallery/tpl-welcome'))
  }
  await pane.getByText('Close', { exact: true }).click()
  await page.getByLabel('Renderer', { exact: true }).selectOption('primer')
  await page.waitForURL('**/gallery/tpl-welcome?renderer=primer')
  await page.getByText('Hotel Miramar', { exact: false }).first().waitFor()
  console.log('PASS gallery')
  await page.goto(base + '/explorer/contracts.html#auto-save')
  await page.getByRole('heading', { name: 'auto-save' }).waitFor()
  await page.getByLabel('Source 2').selectOption('rs')
  assert.match(await page.locator('#compare pre').last().textContent(), /persist/)
  await page.getByLabel('Search cases').fill('listing-column-options')
  await page.getByRole('link', { name: 'listing-column-options' }).click()
  await page.locator('#compare pre').first().waitFor()
  for (const ext of ['java', 'cs', 'ts', 'py', 'rs']) {
    await page.getByLabel('Source 1').selectOption(ext)
    assert.match(await page.locator('#compare pre').first().textContent(), /9rem/)
  }
  await page.locator('#expected summary').click()
  assert.match(await page.locator('#expected pre').innerText(), /9rem/)
  console.log('PASS contracts')
} finally {
  await browser.close()
}
