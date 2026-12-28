// Exercise the selector on a deep link and verify a real page in each web renderer.
import { createRequire } from 'node:module'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
const require = createRequire(resolve(process.env.PLAYWRIGHT_FROM ||
  fileURLToPath(new URL('../../../e2e/', import.meta.url)), 'package.json'))
const { chromium } = require('playwright')
const browser = await chromium.launch()
const route = '/components/visualisation/calendar'
try {
  const page = await browser.newPage()
  const errors = []
  page.on('pageerror', e => errors.push(e.message))
  page.on('response', r => { if (r.status() >= 400) errors.push(r.status() + ' ' + r.url()) })
  await page.goto((process.env.EXPLORER_URL || 'http://localhost:8640') + route)
  const picker = page.getByLabel('Renderer', { exact: true })
  for (const name of (process.env.RENDERERS || 'vaadin-lit,vaadin-aura,primer,ui5,slds,redwood,default').split(',')) {
    errors.length = 0
    try {
      await Promise.all([
        page.waitForURL(url => url.pathname === route && url.searchParams.get('renderer') === name,
          { waitUntil: 'commit', timeout: 10000 }),
        picker.selectOption(name, { timeout: 10000 }),
      ])
      await page.waitForLoadState('domcontentloaded', { timeout: 15000 })
      if (await picker.inputValue({ timeout: 5000 }) !== name) throw Error('Selector lost its value')
      await page.getByText('A month (or week, day, list)', { exact: false }).first().waitFor({ timeout: 12000 })
      await page.getByText('View code', { exact: false }).first().waitFor({ timeout: 5000 })
      if (!errors.length) console.log('PASS', name)
    } catch (e) {
      errors.push(e.message.split('\n')[0])
    }
    if (errors.length) {
      console.error('FAIL', name, errors.slice(0, 4))
      process.exitCode = 1
    }
  }
} finally {
  await browser.close()
}
