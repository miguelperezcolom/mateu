// Verify the matrix deep link, source tabs and the conformance cases in a real browser.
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
  // a renderer's entry file keeps its name between builds: a browser must ask for it every time
  for (const file of ['renderer.js', 'code-view.js', 'renderers/primer/assets/mateu-primer.js', 'renderers/ui5/assets/mateu-ui5.js',
    'renderers/slds/assets/mateu-slds.js']) {
    const answer = await page.request.head(base + '/explorer/' + file)
    assert.equal(answer.status(), 200, file)
    assert.match(answer.headers()['cache-control'] || '', /no-cache/, file)
  }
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
  // the conformance cases: find one, open it, and read every language on both sides
  await page.goto(base + '/conformance?renderer=default')
  await page.getByPlaceholder('Search').fill('listing-column-options')
  await page.keyboard.press('Enter')
  await page.getByText('1 item').waitFor()
  await page.getByText('listing-column-options', { exact: true }).click()
  await page.waitForURL('**/conformance/listing-column-options')
  for (const [strip, open] of [['first', 'Java'], ['second', 'TypeScript']]) {
    const code = page.locator(`explorer-code-view[strip=${strip}]`).filter({ visible: true })
    await code.locator('pre').waitFor() // the tab it opens at
    const side = page.locator(`[role=tablist]`, { has: page.getByRole('tab', { name: 'Rust', exact: true }) }).nth(strip === 'first' ? 0 : 1)
    assert.equal(await side.getByRole('tab', { selected: true }).textContent(), open)
    for (const language of ['Java', 'C#', 'TypeScript', 'Python', 'Rust']) {
      await side.getByRole('tab', { name: language, exact: true }).click()
      await code.locator('pre', { hasText: '9rem' }).waitFor()
    }
  }
  assert.match(await page.locator('explorer-code-view[strip=answer] pre').first().textContent(), /9rem/)
  console.log('PASS conformance')
} finally {
  await browser.close()
}
