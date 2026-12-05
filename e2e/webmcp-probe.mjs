// WebMCP in a real browser (design/agent-ui-protocols/webmcp.md). Chrome's WebMCP is an origin
// trial, so the probe plays the browser's side: a stand-in `document.modelContext` injected before
// the page loads records what the page registers, and the probe calls the tools as an agent would.
//
//   BASE=http://localhost:8820 ROUTE=/webmcp-lab/person node webmcp-probe.mjs
//
// The app at BASE must have @App(webMcp = true), a menu entry whose route holds "other", and ROUTE
// must be a form with a required field `name`, an integer `age` and an action `save` answering
// "Saved <name>, <age>" — the SUT's WebMcpLabApp (e2e/sut/modules/sample1, `/webmcp-lab`) is one.
// It runs on every web renderer (the SUT built with -Dmateu.renderer=mateu-<renderer>): only the
// "agent operating" notice and its Stop are found by each renderer's own markup.
// Exits non-zero when a check fails.
import { chromium } from 'playwright'

const BASE = process.env.BASE ?? 'http://localhost:8731'
const ROUTE = process.env.ROUTE ?? '/person'

const results = []
const check = (name, ok, detail = '') => {
    results.push({ name, ok })
    const suffix = detail ? ' — ' + detail : ''
    console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${suffix}`)
}

const browser = await chromium.launch()
const page = await browser.newPage()
page.on('pageerror', (e) => console.log('pageerror:', e.message))

await page.addInitScript(() => {
    const tools = new Map()
    window.__webmcp = { tools, registrations: 0 }
    document.modelContext = {
        registerTool(tool, options = {}) {
            window.__webmcp.registrations++
            tools.set(tool.name, tool)
            options.signal?.addEventListener('abort', () => { if (tools.get(tool.name) === tool) tools.delete(tool.name) })
        },
    }
})

const names = () => page.evaluate(() => [...window.__webmcp.tools.keys()].sort((a, b) => a.localeCompare(b)))
const call = (name, input) => page.evaluate(async ([n, i]) => {
    const tool = window.__webmcp.tools.get(n)
    if (!tool) return { missing: true }
    return await tool.execute(i)
}, [name, input])
const waitForTool = (name, present = true) => page.waitForFunction(([n, p]) => window.__webmcp.tools.has(n) === p, [name, present], { timeout: 45_000 })
    .then(() => true, () => false)

try {
    await page.goto(BASE + ROUTE)
    // Redwood boots from the CDN and its chains: the first tools take longer

    check('the screen’s own tool is registered', await waitForTool('action_save'), JSON.stringify(await names()))
    const fixed = ['mateu_describe_screen', 'mateu_navigate', 'mateu_run_action', 'mateu_set_fields']
    const now = await names()
    check('the four fixed tools are registered', fixed.every(n => now.includes(n)), JSON.stringify(now))

    const schema = await page.evaluate(() => window.__webmcp.tools.get('action_save').inputSchema)
    check('the action tool takes the form’s fields', !!schema?.properties?.name && schema.required?.includes('name'), JSON.stringify(schema))

    const described = await call('mateu_describe_screen', {})
    check('describe reads the screen', !described.isError && described.content?.[0]?.text?.includes('"name"'))

    const bad = await call('action_save', { name: 42 })
    check('an input the schema refuses is refused before anything happens', bad.isError === true && /must be a string/.test(bad.content[0].text), bad.content?.[0]?.text)

    const saved = await call('action_save', { name: 'Ada', age: 41 })
    const text = saved.content?.[0]?.text ?? ''
    check('the action tool types and presses: the server answered', !saved.isError && text.includes('Saved Ada, 41'), text.substring(0, 300))
    check('the field shows what the agent typed', await page.evaluate(() => {
        const visit = (root) => {
            for (const el of root.querySelectorAll('*')) {
                if (el.field?.fieldId === 'name' && el.value === 'Ada') return true
                if (el.shadowRoot && visit(el.shadowRoot)) return true
            }
            return false
        }
        return visit(document)
    }) || text.includes('"value":"Ada"'))

    // the notice: Vaadin's <mateu-agent-operating>, the React renderers' strip, Redwood's band
    const NOTICE = 'mateu-agent-operating, .mateu-agent-operating, #mateuAgentOperating:not([hidden])'
    check('the user sees an agent is operating', await page.waitForSelector(NOTICE, { state: 'attached', timeout: 5_000 }).then(() => true, () => false))

    const refused = await call('mateu_run_action', { actionId: 'drop-database' })
    check('an action the screen does not offer is refused', refused.isError === true && refused.content[0].text.includes('not offered'), refused.content?.[0]?.text)

    const routes = await page.evaluate(() => window.__webmcp.tools.get('mateu_navigate').inputSchema.properties.route.enum)
    const other = routes.find(r => r.includes('other'))
    const navigated = await call('mateu_navigate', { route: other })
    check('navigate opens a menu screen', !navigated.isError && /Other page|other/.test(navigated.content[0].text), navigated.content?.[0]?.text?.substring(0, 200))
    check('the previous screen’s tools go when the screen changes', await waitForTool('action_save', false), JSON.stringify(await names()))

    // Stop, as the user: every tool goes. The navigation above was the agent's too, so the notice is up.
    const STOP = ['mateu-agent-operating vaadin-button', 'mateu-agent-operating button', '.mateu-agent-operating button', '#mateuAgentStop']
    for (const selector of STOP) {
        const stop = page.locator(selector).first()
        if (await stop.isVisible().catch(() => false)) { await stop.click(); break }
    }
    check('Stop takes every tool away', await page.waitForFunction(() => window.__webmcp.tools.size === 0, null, { timeout: 5_000 }).then(() => true, () => false), JSON.stringify(await names()))
} finally {
    await browser.close()
}

const failed = results.filter(r => !r.ok)
console.log(`\n${results.length - failed.length}/${results.length} checks passed`)
process.exit(failed.length ? 1 : 0)
