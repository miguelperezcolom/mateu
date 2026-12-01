/**
 * End-to-end probe of OFFLINE OPERATION + SYNC in the WEB renderers (Vaadin, and the React ones:
 * Primer, SAP UI5, Salesforce SLDS — RENDERER=…) against
 * demo/demo-field-service (design/offline/offline-sync.md §10.1, protocol.md §4):
 *
 *   1. the page opens online: the app says it works offline (AppDto.offline), the offline client
 *      loads lazily, the SQLite-in-WebAssembly database is created on OPFS, the sync runs (manifest,
 *      packs, the work orders pulled) and the header's indicator says "Synced"
 *   2. the network goes AND the page is reloaded: the service worker serves the page, the shell and the
 *      listing are answered from the device; the banner says how old the data is
 *   3. offline: search, open, edit + save, create a work order, create an inspection (its work-order
 *      lookup answered from the device); "N pending"; the changed rows say "Not synced"
 *   4. the network comes back: the changes are pushed, the server holds them
 *   5. a conflict: a SECOND browser context changes the same record online while this one edits it
 *      offline → "1 needs attention" → Sync panel → Resolve (the RecordMerge built on the device) →
 *      synced, the server holds the chosen value on top of the other change
 *
 * Usage:
 *   cd demo/demo-field-service && mvn spring-boot:run            (port 8690, the Vaadin renderer)
 *   cd e2e && node web-offline-probe.mjs
 * Env: BASE (default http://localhost:8690), RENDERER (vaadin | primer | ui5 | slds — the renderer the
 * app serves; default vaadin), SHOTS (dir, optional), HEADED=1.
 * To serve the demo with another renderer, put that renderer's jar on its classpath instead of
 * mateu-vaadin (io.mateu:mateu-primer / mateu-ui5 / mateu-slds).
 */
import { mkdirSync } from 'node:fs'
import { chromium } from 'playwright'

const BASE = process.env.BASE ?? 'http://localhost:8690'
const RENDERER = process.env.RENDERER ?? 'vaadin'
const VAADIN = RENDERER === 'vaadin'
const SHOTS = process.env.SHOTS
if (SHOTS) mkdirSync(SHOTS, { recursive: true })
const SHELL = 'io.mateu.demo.fieldservice.Shell'

let failures = 0
let checks = 0
const check = (ok, what) => {
    checks++
    console.log(`${ok ? '✓' : '✗'} ${String(what).replace(/[\r\n]+/g, ' ')}`)
    if (!ok) failures++
}

/** The server's side, as another client sees it (the protocol itself, no browser). */
const sync = async (actionId, parameters, headers = {}) => {
    const res = await fetch(`${BASE}/mateu/v3/sync/x`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...headers },
        body: JSON.stringify({ route: '', consumedRoute: '_empty', serverSideType: SHELL, actionId, componentState: {}, parameters }),
    })
    const json = await res.json()
    return json.fragments?.find((f) => f.data)?.data
}
const serverWorkOrders = async () => (await sync('_offline-pull', { dataset: 'work-orders', cursor: null, limit: 1000 }))._offline_pull.upserts
const serverInspections = async () => {
    const res = await fetch(`${BASE}/mateu/v3/sync/inspections`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ route: '/inspections', consumedRoute: '/inspections', serverSideType: 'io.mateu.demo.fieldservice.Inspections', actionId: 'search', initiatorComponentId: 'x', componentState: { _route: 'list', page: 0, size: 100, searchText: '' }, parameters: {} }),
    })
    const json = await res.json()
    return json.fragments?.[0]?.data?.crud?.page?.content ?? []
}

const browser = await chromium.launch({ headless: !process.env.HEADED })
const context = await browser.newContext({ viewport: { width: 1280, height: 860 } })
const page = await context.newPage()
const errors = []
page.on('pageerror', (e) => errors.push(e.message))
const shot = async (name) => SHOTS && page.screenshot({ path: `${SHOTS}/${name}.png` })

const indicatorText = async (p = page) => (await p.getByTestId('sync-indicator').innerText({ timeout: 1000 }).catch(() => ''))
    .replace(/^[✓↻!↑]\s*/, '').replace(/\s+/g, ' ').trim()
const waitIndicator = async (re, timeout = 30000, p = page) => {
    const start = Date.now()
    while (Date.now() - start < timeout) {
        const t = await indicatorText(p)
        if (re.test(t)) return t
        await p.waitForTimeout(250)
    }
    return indicatorText(p)
}
const waitText = async (s, timeout = 15000, p = page) => p.getByText(s, { exact: false }).locator('visible=true').first().waitFor({ timeout }).then(() => true, () => false)
const button = (name, p = page) => p.getByRole('button', { name }).locator('visible=true').first()
// a required field's name may start with its mark ("* Title" in SLDS)
const field = (label, p = page) => p.getByRole('textbox', { name: new RegExp(`^\\*?\\s*${label}`) }).locator('visible=true').first()
const BANNER = VAADIN ? '[data-testid="connectivity-banner"]' : '[data-mateu-connectivity]'
// the connectivity strip (offline it says how old the data is, and "Not synced" for the record on screen)
const banner = async () => (await page.locator(BANNER).first().innerText({ timeout: 2000 }).catch(() => '')).replace(/\s+/g, ' ').trim()
const goOffline = async () => {
    await context.setOffline(true)
    await page.evaluate(() => window.dispatchEvent(new Event('offline')))
}
const goOnline = async () => {
    await context.setOffline(false)
    await page.evaluate(() => window.dispatchEvent(new Event('online')))
}
const search = async (text) => {
    const box = page.locator('mateu-filter-bar input, input[type="search"], .mateu-listing-search input, form[role="search"] input').locator('visible=true').first()
    await box.fill(text)
    await box.press('Enter')
    await page.waitForTimeout(1200)
}

/** The new work order's status: Vaadin's select, a native select, or the design system's own picker. */
const chooseStatus = async (value) => {
    if (VAADIN) {
        await page.locator('vaadin-select').locator('visible=true').first().click()
        await page.getByRole('option', { name: value, exact: true }).first().click().catch((e) => errors.push(`status: ${e.message}`))
        return
    }
    const native = page.locator('select').locator('visible=true').first()
    if (await native.count()) {
        await native.selectOption({ label: value }).catch((e) => errors.push(`status: ${e.message}`))
        return
    }
    const picker = page.getByRole('combobox', { name: /^Status/ }).or(page.getByRole('button', { name: /^Status/ })).locator('visible=true').first()
    await picker.click().catch((e) => errors.push(`status: ${e.message}`))
    await page.getByRole('option', { name: value, exact: true }).locator('visible=true').first().click().catch((e) => errors.push(`status: ${e.message}`))
}

console.log(`renderer: ${RENDERER} at ${BASE}`)

// 1 ─ online: activation + first sync
await page.goto(`${BASE}/workOrders`, { timeout: 120000 })
check(await waitText('Boiler does not ignite', 60000), 'the work orders list opens online')
const first = await waitIndicator(/^Synced$/, 60000)
check(first === 'Synced', `the offline client loaded lazily and synced (indicator: "${first}")`)
const storage = await page.evaluate(async () => {
    const root = await navigator.storage.getDirectory()
    const names = []
    for await (const [name] of root.entries()) names.push(name)
    return { opfs: names, controlled: !!navigator.serviceWorker?.controller }
})
check(storage.opfs.includes('.mateu-offline'), `the copy is a SQLite database on OPFS (${storage.opfs.join(', ')})`)
check(storage.controlled, 'the service worker controls the page')
// a second online visit: everything the page and its worker loaded is in the service worker's cache
await page.reload()
check(await waitText('Boiler does not ignite', 60000), 'the list opens again online')
await waitIndicator(/^Synced$/, 60000)
await page.waitForTimeout(1500)
await shot('1-online')

// 2 ─ the network goes, and the page is reloaded with no network
const target = (await serverWorkOrders()).find((w) => w.title === 'Leak under kitchen sink')
await goOffline()
await page.reload({ timeout: 30000 }).catch((e) => errors.push(`reload: ${e.message}`))
check(await waitText('Boiler does not ignite', 30000), 'reloaded with NO network: the service worker serves the page, the list is answered on the device')
check(/Synced/.test(await waitIndicator(/Synced/, 15000)), 'the indicator is in the header offline too')
const line = await banner()
check(/Offline — data from/.test(line), `the banner says how old the data is ("${line}")`)
await shot('2-offline-reloaded')

// 3 ─ working offline
await search('kitchen')
const afterSearch = await page.evaluate(() => document.body.innerText)
const gridText = await page.locator(VAADIN ? 'vaadin-grid' : '#mateu-main').first().innerText().catch(() => '')
check(/Leak under kitchen sink/.test(gridText + afterSearch) && !/Boiler does not ignite/.test(gridText), 'search runs offline, with the server\'s rules')
await shot('3-offline-search')

await page.getByText('Leak under kitchen sink').locator('visible=true').first().click()
check(await waitText('Restaurant Es Port'), 'a work order opens offline')
await page.waitForTimeout(1000)
await shot('3b-offline-view')
await button(/^Edit/).click()
await page.waitForTimeout(1200)
await shot('3c-offline-edit-form')
await field('Title').fill('Leak under kitchen sink — checked offline')
await shot('4-offline-edit')
await button(/^Save/).click()
check(await waitText('Saved on this device'), 'saving offline says it was saved on the device')
check(/1 pending/.test(await waitIndicator(/1 pending/)), 'the indicator counts 1 pending')
await page.waitForTimeout(800)
check(/Not synced/.test(await banner()), `the record on screen says "Not synced" ("${await banner()}")`)

await page.goto(`${BASE}/workOrders/new`).catch((e) => errors.push(`new: ${e.message}`))
await page.waitForTimeout(1500)
const created = `Offline order ${Date.now()}`
await field('Title').fill(created)
await field('Customer').fill('Hotel Offline')
await chooseStatus('Open')
await page.waitForTimeout(400)
await shot('5-offline-new')
await button(/^(Create|Save)/).click()
check(await waitText('Saved on this device'), 'a new work order is created offline')
check(/2 pending/.test(await waitIndicator(/2 pending/)), 'the indicator counts 2 pending')

await page.goto(`${BASE}/workOrders`).catch(() => undefined)
check(await waitText('Not synced', 20000), 'the changed rows say "Not synced" in the listing')
await shot('6-offline-not-synced-rows')

await page.goto(`${BASE}/inspections/new`).catch(() => undefined)
await page.waitForTimeout(1500)
await field('Readings').fill('Pressure 1.5 bar')
if (VAADIN) {
    const lookup = page.getByRole('combobox', { name: /^Work order/ }).locator('visible=true').first()
    await lookup.click().catch(() => undefined)
    await lookup.pressSequentially('kitchen', { delay: 60 }).catch(() => undefined)
} else {
    // the React renderers' lookup: a button opening the design system's select panel, with its filter
    // (SAP's anchor is named by its placeholder, not by the field's label: the form's only "Select…")
    await page.getByRole('button', { name: /Work order/ }).or(page.getByRole('combobox', { name: /Work order/ }))
        .or(page.getByRole('button', { name: /^Select/ })).locator('visible=true').first().click().catch((e) => errors.push(`lookup: ${e.message}`))
    await page.waitForTimeout(600)
    await page.keyboard.type('kitchen', { delay: 60 })
}
const option = page.getByRole('option', { name: /Leak under kitchen sink/ })
    .or(page.locator('ui5-li').filter({ hasText: /Leak under kitchen sink/ })).locator('visible=true').first()
check(await option.waitFor({ timeout: 10000 }).then(() => true, () => false), 'the work-order lookup is answered from the device')
await option.click().catch(() => undefined)
await page.waitForTimeout(500)
// a photo taken offline: kept on the device, uploaded through the field's FileStorage at the next sync
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFBQIAX8jx0gAAAABJRU5ErkJggg==', 'base64')
await page.locator(VAADIN ? 'mateu-file-upload input[type=file]' : 'input[type=file]').first().setInputFiles({ name: 'installation.png', mimeType: 'image/png', buffer: png })
await page.waitForTimeout(800)
check(await waitText('installation.png', 5000), 'a photo chosen offline is attached to the inspection')
await shot('7-offline-inspection')
await button(/^(Create|Save)/).click()
const inspectionSaved = await waitText('Saved on this device')
await shot('7b-offline-inspection-saved')
check(inspectionSaved, 'an inspection is created offline')
check(/3 pending/.test(await waitIndicator(/3 pending/)), 'the indicator counts 3 pending')
const nothingYet = (await serverWorkOrders()).find((w) => w.id === target.id)
check(nothingYet.title === 'Leak under kitchen sink', 'the server has not seen the changes yet')

// 4 ─ the network comes back
await goOnline()
const back = await waitIndicator(/^Synced$/, 60000)
check(back === 'Synced', `the changes are sent when the connection is back (indicator: "${back}")`)
const after = await serverWorkOrders()
const edited = after.find((w) => w.id === target.id)
check(edited.title === 'Leak under kitchen sink — checked offline' && edited.version === target.version + 1, 'the server holds the edit, one version up')
check(after.some((w) => w.title === created), 'the server holds the work order created offline (its device key kept)')
const inspections = await serverInspections()
const inspection = inspections.find((i) => i.readings === 'Pressure 1.5 bar')
check(inspection?.workOrderId === target.id, 'the server holds the inspection created offline, with the work order picked offline')
check(/^mateu-file:/.test(inspection?.photo ?? ''), `its photo was uploaded at sync time (${String(inspection?.photo).slice(0, 40)}…)`)
await shot('8-synced')

// 5 ─ a conflict made from a second browser context, resolved in the Sync panel
const victim = (await serverWorkOrders()).find((w) => w.id === target.id)
await page.goto(`${BASE}/workOrders/${victim.id}`)
check(await waitText('checked offline', 30000), 'the record opens again (online)')
await waitIndicator(/^Synced$/, 30000)
await goOffline()
await button(/^Edit/).click()
await page.waitForTimeout(1200)
await field('Technician').fill('dani (offline)')
await button(/^Save/).click()
await waitText('Saved on this device')

const other = await browser.newContext({ viewport: { width: 1280, height: 860 } })
const page2 = await other.newPage()
await page2.goto(`${BASE}/workOrders/${victim.id}`, { timeout: 60000 })
await waitText('checked offline', 30000, page2)
await button(/^Edit/, page2).click()
await page2.waitForTimeout(1200)
await field('Technician', page2).fill('erik (office)')
await button(/^Save/, page2).click()
await page2.waitForTimeout(2000)
const theirs = (await serverWorkOrders()).find((w) => w.id === victim.id)
check(theirs.technician === 'erik (office)' && theirs.version === victim.version + 1, 'a second browser context changed the same record on the server')
await other.close()

await goOnline()
const attention = await waitIndicator(/needs attention/, 60000)
check(/1 needs attention/.test(attention), `the conflict waits for the user (indicator: "${attention}")`)
await page.getByTestId('sync-indicator').click()
const panel = page.getByTestId('sync-screen')
await panel.waitFor({ timeout: 10000 })
check(await panel.getByText('Changed by someone else in the meantime').waitFor({ timeout: 10000 }).then(() => true, () => false), 'the Sync panel lists the conflict')
await shot('9-sync-panel-conflict')
await page.getByRole('button', { name: /^Resolve/ }).first().click()
check(await waitText('Changed by someone else while you were offline'), 'Resolve opens the RecordMerge built on the device')
await shot('10-record-merge')
await page.getByRole('button', { name: /Keep these values/ }).first().click()
await page.waitForTimeout(500)
const resolved = await waitIndicator(/^Synced$/, 60000)
check(resolved === 'Synced', `the decision is sent (indicator: "${resolved}")`)
const final = (await serverWorkOrders()).find((w) => w.id === victim.id)
check(final.technician === 'dani (offline)' && final.version === victim.version + 2, `the server holds the chosen value on top of the other change (${final.technician}, v${final.version})`)
await page.keyboard.press('Escape')
await shot('11-resolved')

check(errors.length === 0, `no page errors${errors.length ? ': ' + errors.join(' | ') : ''}`)
await browser.close()
console.log(failures === 0 ? `\nALL ${checks} CHECKS PASSED (${RENDERER})` : `\n${failures} OF ${checks} CHECK(S) FAILED (${RENDERER})`)
process.exit(failures === 0 ? 0 : 1)
