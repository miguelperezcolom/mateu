/**
 * End-to-end probe of OFFLINE OPERATION + SYNC in the React Native app (Expo web) against
 * demo/demo-field-service (design/offline/protocol.md §5, offline-sync.md §7):
 *
 *   1. the app opens online, the offline session activates (AppDto.offline) and syncs: manifest,
 *      packs, the work orders pulled; the indicator says "Synced"
 *   2. the network is cut (the browser offline + every request to the backend aborted)
 *   3. listing + search answered on the device; a work order opened, edited and saved; an
 *      inspection created; the rows changed here say "Not synced"; the indicator "2 pending"
 *   4. the network comes back: the changes are pushed, the server holds them
 *   5. a conflict: the same record changed on the server from another session while this one edits
 *      it offline → "1 needs attention" → Sync screen → Resolve (the RecordMerge) → synced, the
 *      server holds the chosen value
 *
 * Usage:
 *   cd demo/demo-field-service && java -jar target/demo-field-service-1.0-SNAPSHOT.jar --server.port=8700
 *   cd frontend/app/react-native && CI=1 EXPO_PUBLIC_MATEU_BACKEND_PORT=8700 npx expo start --web --port 8701
 *   cd e2e && node rn-offline-probe.mjs
 * Env: RN_URL (default http://localhost:8701), BACKEND (default http://localhost:8700), SHOTS (dir, optional).
 * Expo web has no SQLCipher: the web build keeps the offline copy in localStorage (src/offline/platformDb.web.ts).
 */
import { mkdirSync } from 'node:fs'
import { chromium } from 'playwright'

const RN_URL = process.env.RN_URL ?? 'http://localhost:8701'
const BACKEND = process.env.BACKEND ?? 'http://localhost:8700'
const SHOTS = process.env.SHOTS
if (SHOTS) mkdirSync(SHOTS, { recursive: true })
const SHELL = 'io.mateu.demo.fieldservice.Shell'

let failures = 0
const check = (ok, what) => {
    console.log(`${ok ? '✓' : '✗'} ${what}`)
    if (!ok) failures++
}

/** The server's side, as another client sees it (the offline protocol itself, no browser). */
const sync = async (actionId, parameters, headers = {}) => {
    const res = await fetch(`${BACKEND}/mateu/v3/sync/x`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...headers },
        body: JSON.stringify({ route: '', consumedRoute: '_empty', serverSideType: SHELL, actionId, componentState: {}, parameters }),
    })
    const json = await res.json()
    return json.fragments?.find((f) => f.data)?.data
}
const serverWorkOrders = async () => (await sync('_offline-pull', { dataset: 'work-orders', cursor: null, limit: 1000 }))._offline_pull.upserts
const serverInspections = async () => {
    const res = await fetch(`${BACKEND}/mateu/v3/sync/inspections`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ route: '/inspections', consumedRoute: '/inspections', serverSideType: 'io.mateu.demo.fieldservice.Inspections', actionId: 'search', initiatorComponentId: 'x', componentState: { _route: 'list', page: 0, size: 100, searchText: '' }, parameters: {} }),
    })
    const json = await res.json()
    return json.fragments?.[0]?.data?.crud?.page?.content ?? []
}

const browser = await chromium.launch()
const context = await browser.newContext({ viewport: { width: 1280, height: 800 } })
// the demo's plain REST API (/api/parts, the YAML pages' sources) answers no CORS: Expo web is
// another origin (a phone has none), so the probe passes those calls through with the headers
const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*', 'Access-Control-Allow-Methods': 'GET,POST,PUT,DELETE,OPTIONS' }
await context.route(`${BACKEND}/api/**`, async (route) => {
    if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors })
    const res = await route.fetch()
    return route.fulfill({ response: res, headers: { ...res.headers(), ...cors } })
})
const page = await context.newPage()
const shot = async (name) => SHOTS && page.screenshot({ path: `${SHOTS}/${name}.png` })
const errors = []
page.on('pageerror', (e) => errors.push(e.message))
const indicator = () => page.getByTestId('sync-indicator')
// the icon is a glyph of the icon font (a private-use code point): left out
const indicatorText = async () => (await indicator().innerText().catch(() => '')).replace(/[\uE000-\uF8FF\u{F0000}-\u{FFFFF}]/gu, '').replace(/\s+/g, ' ').trim()
const waitIndicator = async (re, timeout = 30000) => {
    const start = Date.now()
    while (Date.now() - start < timeout) {
        const t = await indicatorText()
        if (re.test(t)) return t
        await page.waitForTimeout(250)
    }
    return indicatorText()
}
const text = () => page.evaluate(() => document.body.innerText)
const waitText = async (s, timeout = 15000) => page.getByText(s, { exact: false }).first().waitFor({ timeout }).then(() => true, () => false)
const tab = (name) => page.getByRole('tab', { name }).first().click()
const button = (name) => page.getByRole('button', { name }).locator('visible=true').first()

// 1 ─ online: activation + first sync
await page.goto(RN_URL, { timeout: 180000 })
check(await waitText('Boiler does not ignite', 120000), 'the work orders list opens online')
const first = await waitIndicator(/^Synced$/, 60000)
check(first === 'Synced', `the offline session activated and synced (indicator: "${first}")`)
const pulled = await page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('mateu-offline-')))
check(pulled.length === 1, `one offline copy for this UI and owner (${pulled.join(', ')})`)
await shot('1-online')

// 2 ─ the network goes
const target = (await serverWorkOrders()).find((w) => w.title === 'Leak under kitchen sink')
await context.setOffline(true)
await context.route(`${BACKEND}/**`, (route) => route.abort('internetdisconnected'))
await page.evaluate(() => window.dispatchEvent(new Event('offline')))

// 3 ─ working offline
await tab('Inspections')
await page.waitForTimeout(1500)
await tab('Work orders')
check(await waitText('Boiler does not ignite'), 'the listing opens offline (answered on the device)')
const stale = await page.getByTestId('offline-stale').innerText().catch(() => '')
check(/Offline — data from/.test(stale), `the screen says how old its data is ("${stale}")`)
const search = page.getByPlaceholder(/search/i).first()
await search.fill('kitchen')
await search.press('Enter')
await page.waitForTimeout(1500)
const afterSearch = await text()
check(afterSearch.includes('Leak under kitchen sink') && !afterSearch.includes('Boiler does not ignite'), 'search runs offline, with the server\'s rules')
await shot('2-offline-search')

await page.getByText('Leak under kitchen sink').first().click()
check(await waitText('Restaurant Es Port'), 'a work order opens offline')
await button(/^Edit/).click()
await page.waitForTimeout(1500)
const titleInput = page.getByRole('textbox', { name: /^Title/ }).locator('visible=true').first()
await titleInput.fill('Leak under kitchen sink — checked offline')
await shot('3-offline-edit')
await button(/^Save/).click()
check(await waitText('Saved on this device'), 'saving offline says it was saved on the device')
check(/1 pending/.test(await waitIndicator(/1 pending/)), 'the indicator counts 1 pending')
await page.waitForTimeout(800)
check((await page.getByTestId('offline-bar').innerText()).includes('Not synced'), 'the record says "Not synced"')
await shot('4-offline-saved')

await tab('Inspections')
await page.waitForTimeout(1500)
await button(/^New/).click()
await page.waitForTimeout(1500)
await page.getByRole('textbox', { name: /Readings/ }).locator('visible=true').first().fill('Pressure 1.5 bar')
await shot('5-offline-new-inspection')
// the work order lookup is answered from the work-orders copy on the device
await page.getByRole('button', { name: /Work order id/ }).locator('visible=true').first().click()
await page.getByPlaceholder('Search…').fill('kitchen')
const option = page.getByText('Leak under kitchen sink', { exact: false }).locator('visible=true').last()
check(await option.waitFor({ timeout: 10000 }).then(() => true, () => false), 'the lookup finds the work order offline')
await option.click().catch(() => undefined)
await page.waitForTimeout(500)
await button(/^(Create|Save)/).click()
check(await waitText('Saved on this device'), 'an inspection is created offline')
// its view, answered on the device, reads as online: titled by its readings (Inspection.toString),
// the work order chosen in the lookup shown by its label — never the record's UUID, never empty
// (only what is ON SCREEN counts: the other tabs stay mounted, hidden)
await page.waitForTimeout(1000)
const onScreen = (re) => page.getByText(re).locator('visible=true')
const keysShown = await onScreen(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/).allInnerTexts()
check(await onScreen(/^Pressure 1\.5 bar$/).count() > 0 && keysShown.length === 0, `the new inspection is titled as online, not by its key${keysShown.length ? ` (${keysShown.join(', ')})` : ''}`)
check(await onScreen(/Leak under kitchen sink/).count() > 0, 'the inspection view shows the work order picked in the lookup')
await shot('5b-offline-inspection-view')
check(/2 pending/.test(await waitIndicator(/2 pending/)), 'the indicator counts 2 pending')
await tab('Work orders')
check(await waitText('Not synced'), 'the changed row says "Not synced" in the listing')
await shot('6-offline-not-synced-row')
const nothingYet = (await serverWorkOrders()).find((w) => w.id === target.id)
check(nothingYet.title === 'Leak under kitchen sink', 'the server has not seen the change yet')

// 4 ─ the network comes back
await context.unroute(`${BACKEND}/**`)
await context.setOffline(false)
await page.evaluate(() => window.dispatchEvent(new Event('online')))
const back = await waitIndicator(/^Synced$/, 60000)
check(back === 'Synced', `the changes are sent when the connection is back (indicator: "${back}")`)
await page.waitForTimeout(1000)
const lineOnline = await page.getByTestId('offline-bar').innerText().catch(() => '')
check(!/Offline/.test(lineOnline), `online again, the bar no longer says "Offline — data from …" ("${lineOnline.replace(/\s+/g, ' ').trim()}")`)
check(!(await page.getByTestId('offline-bar').innerText()).includes('Not synced'), 'the record no longer says "Not synced"')
const after = (await serverWorkOrders()).find((w) => w.id === target.id)
check(after.title === 'Leak under kitchen sink — checked offline' && after.version === target.version + 1, 'the server holds the edit, one version up')
const inspections = await serverInspections()
check(inspections.some((i) => i.readings === 'Pressure 1.5 bar'), 'the server holds the inspection created offline')
check(inspections.find((i) => i.readings === 'Pressure 1.5 bar')?.workOrderId === target.id, 'with the work order picked offline')
await shot('7-synced')

// 5 ─ a conflict, resolved on the Sync screen
// the work order edited before is still open in the Work orders tab: edit it again, offline
const victim = (await serverWorkOrders()).find((w) => w.id === target.id)
await context.setOffline(true)
await context.route(`${BACKEND}/**`, (route) => route.abort('internetdisconnected'))
await page.evaluate(() => window.dispatchEvent(new Event('offline')))
// (no tab press: pressing the tab on view takes it back to its first screen)
await waitText('checked offline')
await button(/^Edit/).click()
await page.waitForTimeout(1500)
await page.getByRole('textbox', { name: /^Technician/ }).locator('visible=true').first().fill('dani (offline)')
await button(/^Save/).click()
await waitText('Saved on this device')
// meanwhile somebody else changes the same record on the server
const theirs = await sync('_offline-push', {
    dataset: 'work-orders',
    change: { key: victim.id, op: 'update', record: { ...victim, technician: 'erik (office)' }, changedFields: { technician: 'erik (office)' }, baseVersion: victim.version, madeAt: new Date().toISOString(), changeId: crypto.randomUUID() },
}, { 'Idempotency-Key': crypto.randomUUID() })
check(theirs?._offline_push?.result === 'accepted', 'a second session changed the same record on the server')
await context.unroute(`${BACKEND}/**`)
await context.setOffline(false)
await page.evaluate(() => window.dispatchEvent(new Event('online')))
const attention = await waitIndicator(/needs attention/, 60000)
check(/1 needs attention/.test(attention), `the conflict waits for the user (indicator: "${attention}")`)
await indicator().click()
await page.getByTestId('sync-screen').waitFor({ timeout: 10000 })
check((await page.getByTestId('sync-screen').innerText()).includes('Changed by someone else'), 'the Sync screen lists the conflict')
await shot('8-sync-screen-conflict')
await page.getByRole('button', { name: /^Resolve/ }).first().click()
check(await waitText('Changed by someone else while you were offline'), 'Resolve opens the RecordMerge built on the device')
await shot('9-record-merge')
await page.getByRole('button', { name: /Keep these values/ }).first().click()
await page.waitForTimeout(500)
await page.getByRole('button', { name: /^Close$/ }).last().click().catch(() => undefined)
const resolved = await waitIndicator(/^Synced$/, 60000)
check(resolved === 'Synced', `the decision is sent (indicator: "${resolved}")`)
check(!/Offline/.test(await page.getByTestId('offline-bar').innerText().catch(() => '')), 'after the conflict, online, the bar says nothing of being offline')
const final = (await serverWorkOrders()).find((w) => w.id === victim.id)
check(final.technician === 'dani (offline)' && final.version === victim.version + 2, `the server holds the chosen value on top of the other change (${final.technician}, v${final.version})`)
await shot('10-resolved')

// 6 ─ a YAML page over REST sources (protocol.md §7): the Parts catalogue
const partsApi = async (path = '') => (await fetch(`${BACKEND}/api/parts${path}`)).json()
await tab('Parts catalogue')
check(await waitText('Pressure valve', 60000), 'the YAML Parts catalogue lists its REST rows online')
await page.waitForTimeout(1500)
check(/^Synced$/.test(await waitIndicator(/^Synced$/, 60000)), 'the parts dataset synced (pulled by the server from the source)')
const pump = (await partsApi('?page=0&size=100')).content.find((p) => p.name === 'Pump seal kit')
await context.setOffline(true)
await context.route(`${BACKEND}/**`, (route) => route.abort('internetdisconnected'))
await page.evaluate(() => window.dispatchEvent(new Event('offline')))
const partsSearch = page.getByPlaceholder(/search/i).locator('visible=true').first()
await partsSearch.fill('pump')
await partsSearch.press('Enter')
await page.waitForTimeout(1500)
check(await page.getByText('Pump seal kit').locator('visible=true').first().isVisible().catch(() => false)
    && !(await page.getByText('Thermostat').locator('visible=true').first().isVisible().catch(() => false)), 'the parts search runs offline, on the copy')
await shot('11-offline-parts-search')
await page.getByText('Pump seal kit').locator('visible=true').first().click()
check(await waitText('hydraulics'), 'a part opens offline (its record source answered on the device)')
await button(/^Edit/).click()
await page.waitForTimeout(1500)
const partName = page.getByRole('textbox', { name: /^Name/ }).locator('visible=true').first()
await partName.fill('Pump seal kit (checked offline)')
await shot('12-offline-part-edit')
await button(/^Save/).click()
await page.waitForTimeout(1500)
check(/1 pending/.test(await waitIndicator(/1 pending/)), 'the part edit is kept as a change (1 pending)')
check(((await partsApi(`/${pump.id}`)).name) === 'Pump seal kit', 'the API has not seen the edit yet')
await context.unroute(`${BACKEND}/**`)
await context.setOffline(false)
await page.evaluate(() => window.dispatchEvent(new Event('online')))
const partsBack = await waitIndicator(/^Synced$/, 60000)
check(partsBack === 'Synced', `the part edit is sent on reconnect (indicator: "${partsBack}")`)
check(((await partsApi(`/${pump.id}`)).name) === 'Pump seal kit (checked offline)', 'the API holds the edit (pushed through part-update)')
await shot('13-parts-synced')

check(errors.length === 0, `no page errors${errors.length ? ': ' + errors.join(' | ') : ''}`)
await browser.close()
console.log(failures === 0 ? '\nALL CHECKS PASSED' : `\n${failures} CHECK(S) FAILED`)
process.exit(failures === 0 ? 0 : 1)
