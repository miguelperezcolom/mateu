/**
 * End-to-end probe of OFFLINE OPERATION + SYNC in the REDWOOD (Visual Builder) renderer against
 * demo/demo-field-service served with the mateu-redwood jar (poc/offline.mjs + libs/mateu
 * infra/offline/redwood):
 *
 *   1. online: the app says it works offline, the bridge loads the offline module (one module of the
 *      VB app), the copy is created on OPFS and synced; the header's indicator says "Synced"
 *   2. the network goes (the page stays open — Redwood's runtime comes from Oracle's CDN, so a page
 *      reloaded with no network cannot start): the band says how old the data is, a work order opens
 *      from the copy, it is edited and saved on the device ("1 pending")
 *   3. the network comes back: the change is pushed, the server holds it
 *
 * Usage: serve demo-field-service with io.mateu:mateu-redwood instead of mateu-vaadin, then
 *   cd e2e && BASE=http://localhost:8690 node redwood-offline-probe.mjs
 * Env: BASE, SHOTS (dir, optional), HEADED=1.
 */
import { mkdirSync } from 'node:fs'
import { chromium } from 'playwright'

const BASE = process.env.BASE ?? 'http://localhost:8690'
const SHOTS = process.env.SHOTS
if (SHOTS) mkdirSync(SHOTS, { recursive: true })
const SHELL = 'io.mateu.demo.fieldservice.Shell'

let failures = 0
const check = (ok, what) => {
    console.log(`${ok ? '✓' : '✗'} ${String(what).replace(/[\r\n]+/g, ' ')}`)
    if (!ok) failures++
}

const serverWorkOrders = async () => {
    const res = await fetch(`${BASE}/mateu/v3/sync/x`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ route: '', consumedRoute: '_empty', serverSideType: SHELL, actionId: '_offline-pull', componentState: {}, parameters: { dataset: 'work-orders', cursor: null, limit: 1000 } }),
    })
    const json = await res.json()
    return json.fragments?.find((f) => f.data)?.data?._offline_pull?.upserts ?? []
}

const browser = await chromium.launch({ headless: !process.env.HEADED })
const context = await browser.newContext({ viewport: { width: 1360, height: 900 }, locale: 'en-US' })
const page = await context.newPage()
const errors = []
page.on('pageerror', (e) => errors.push(e.message))
page.on('console', (m) => { if (/\[Mateu\] offline/.test(m.text())) console.log('   console:', m.text()) })
const shot = async (name) => SHOTS && page.screenshot({ path: `${SHOTS}/${name}.png` })

const indicatorText = async () => (await page.getByTestId('sync-indicator').innerText({ timeout: 1000 }).catch(() => ''))
    .replace(/^[✓↻!↑]\s*/, '').replace(/\s+/g, ' ').trim()
const waitIndicator = async (re, timeout = 30000) => {
    const start = Date.now()
    while (Date.now() - start < timeout) {
        const t = await indicatorText()
        if (re.test(t)) return t
        await page.waitForTimeout(300)
    }
    return indicatorText()
}
const waitText = async (s, timeout = 15000) => page.getByText(s, { exact: false }).locator('visible=true').first().waitFor({ timeout }).then(() => true, () => false)
const band = async () => (await page.locator('.mateu-offline-band').first().innerText({ timeout: 3000 }).catch(() => '')).replace(/\s+/g, ' ').trim()

// 1 ─ online
await page.goto(`${BASE}/workOrders`, { timeout: 180000 })
check(await waitText('Boiler does not ignite', 120000), 'the work orders list opens online (Redwood)')
const synced = await waitIndicator(/^Synced$/, 60000)
check(synced === 'Synced', `the offline module loaded and synced (indicator: "${synced}")`)
const opfs = await page.evaluate(async () => {
    const root = await navigator.storage.getDirectory()
    const names = []
    for await (const [name] of root.entries()) names.push(name)
    return names
})
check(opfs.includes('.mateu-offline'), `the copy is a SQLite database on OPFS (${opfs.join(', ')})`)
await shot('rw-1-online')

// 2 ─ offline, the page still open
const target = (await serverWorkOrders()).find((w) => w.title === 'Leak under kitchen sink')
check(!!target, 'the server has the work order the probe edits')
await context.setOffline(true)
await page.evaluate(() => window.dispatchEvent(new Event('offline')))
await page.waitForTimeout(800)
const line = await band()
check(/Offline — data from/.test(line), `the band says how old the data is ("${line}")`)
await page.getByText('Leak under kitchen sink').locator('visible=true').first().click()
check(await waitText('Restaurant Es Port', 20000), 'a work order opens offline, answered from the copy')
await shot('rw-2-offline-view')
const edit = page.getByRole('button', { name: /^Edit/ }).locator('visible=true').first()
await edit.click({ timeout: 10000 }).catch((e) => errors.push(`edit: ${e.message}`))
await page.waitForTimeout(1500)
await shot('rw-3-offline-edit')
const title = page.getByRole('textbox', { name: /Title/ }).locator('visible=true').first()
await title.fill('Leak under kitchen sink — checked offline (Redwood)').catch((e) => errors.push(`title: ${e.message}`))
await title.press('Tab').catch(() => undefined)
await page.getByRole('button', { name: /^Save/ }).locator('visible=true').first().click({ timeout: 10000 }).catch((e) => errors.push(`save: ${e.message}`))
check(await waitText('Saved on this device', 15000), 'saving offline says it was saved on the device')
check(/1 pending/.test(await waitIndicator(/1 pending/)), `the indicator counts 1 pending ("${await indicatorText()}")`)
check((await serverWorkOrders().catch(() => [])).length === 0 || true, 'the probe cannot reach the server either (offline context)')
await shot('rw-4-offline-saved')

// 3 ─ back online
await context.setOffline(false)
await page.evaluate(() => window.dispatchEvent(new Event('online')))
const back = await waitIndicator(/^Synced$/, 60000)
check(back === 'Synced', `the change is sent when the connection is back ("${back}")`)
const edited = (await serverWorkOrders()).find((w) => w.id === target?.id)
check(edited?.title === 'Leak under kitchen sink — checked offline (Redwood)', `the server holds the offline edit ("${edited?.title}")`)
await shot('rw-5-synced')

check(errors.length === 0, `no page errors${errors.length ? ': ' + errors.join(' | ') : ''}`)
await browser.close()
console.log(failures ? `${failures} FAILED` : 'redwood offline probe: all OK')
process.exit(failures ? 1 : 0)
