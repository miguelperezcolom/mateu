// The packaged extension (.vsix) in a real VS Code: what the unit tests cannot see, because they play VS Code's part
// themselves. For two months the published editor opened "No page loaded" and every test was green.
//
//   node e2e/run.mjs mateu-visual-editor.vsix     (Linux with no screen: xvfb-run -a node e2e/run.mjs …)
//
// VSCODE_APP=/path/to/the/executable uses a VS Code of your own; otherwise the current stable Linux build is downloaded
// from Microsoft and checked against the SHA-256 it publishes. Nothing of your own VS Code is touched: the profile, the
// extensions and the project are made for the run. Playwright comes from the repository's e2e/ folder. The screenshots
// end up in e2e/out.
import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const { _electron } = createRequire(join(process.env.PLAYWRIGHT_FROM ?? resolve(here, '../../../../e2e'), 'package.json'))('@playwright/test')
const vsix = resolve(process.argv[2] ?? 'mateu-visual-editor.vsix')
if (!existsSync(vsix)) throw new Error(`no such file: ${vsix}`)
const out = join(here, 'out')
rmSync(out, { recursive: true, force: true })
mkdirSync(out)
const work = mkdtempSync(join(tmpdir(), 'mateu-vscode-'))

async function vscode() {
    if (process.env.VSCODE_APP) return process.env.VSCODE_APP
    if (process.platform !== 'linux') throw new Error('set VSCODE_APP to the VS Code executable')
    const platform = `linux-${process.arch === 'arm64' ? 'arm64' : 'x64'}`
    const release = await (await fetch(`https://update.code.visualstudio.com/api/update/${platform}/stable/latest`)).json()
    const answer = await fetch(release.url)
    if (!answer.ok) throw new Error(`${release.url} answered ${answer.status}`)
    const bytes = Buffer.from(await answer.arrayBuffer())
    if (createHash('sha256').update(bytes).digest('hex') !== release.sha256hash) throw new Error('VS Code: the SHA-256 is not the published one')
    const dir = join(work, 'app')
    mkdirSync(dir)
    writeFileSync(join(work, 'vscode.tgz'), bytes)
    execFileSync('tar', ['-xzf', join(work, 'vscode.tgz'), '-C', dir, '--strip-components=1'])
    console.log(`VS Code ${release.productVersion}`)
    return join(dir, 'code')
}

const app = await vscode()
const profile = [`--user-data-dir=${join(work, 'user')}`, `--extensions-dir=${join(work, 'ext')}`]
const cli = process.platform === 'darwin' ? resolve(app, '../../Resources/app/bin/code') : join(dirname(app), 'bin/code')
const page = join(work, 'project/specs/ui/orders.yaml')
const before = 'type: Form\ntitle: Orders   # the title\ncontent:\n  - type: Text\n    text: Hello from the harness\n'
mkdirSync(dirname(page), { recursive: true })
mkdirSync(join(work, 'user/User'), { recursive: true })
writeFileSync(page, before)
writeFileSync(join(dirname(page), 'typo.yaml'), 'type: Form\ncontent:\n  - type: Texto\n    text: Hello\n')
// an app that answers what the editor asks about a page's class: whether the editor reaches the running app
const backend = createServer(async (req, res) => {
    let body = ''
    for await (const part of req) body += part
    res.writeHead(body.includes('__contract__') ? 200 : 404, { 'Content-Type': 'application/json' })
    res.end(JSON.stringify({ commands: [], messages: [], fragments: [], appData: { _contract: { fields: [{ id: 'arrival', label: 'Arrival', dataType: 'date' }], actions: [] } } }))
})
await new Promise((r) => backend.listen(0, '127.0.0.1', r))
writeFileSync(join(dirname(page), 'booking.yaml'), 'viewModel: com.acme.Booking\nlayout:\n  type: Form\n  title: Booking\n  content: []\n')
writeFileSync(join(work, 'user/User/settings.json'), JSON.stringify({
    'mateu.baseUrl': `http://127.0.0.1:${backend.address().port}`,
    'telemetry.telemetryLevel': 'off', 'redhat.telemetry.enabled': false, 'update.mode': 'none', 'extensions.autoUpdate': false,
    'extensions.ignoreRecommendations': true, 'workbench.startupEditor': 'none', 'security.workspace.trust.enabled': false,
    'chat.disableAIFeatures': true, 'workbench.editorAssociations': { '**/orders.yaml': 'mateu.visualEditor', '**/booking.yaml': 'mateu.visualEditor' },
}))
// its dependency (Red Hat's YAML) comes from the marketplace, as for anybody who installs it
execFileSync(cli, [...profile, '--install-extension', vsix], { stdio: 'inherit' })

let failed = 0
const check = (what, ok) => { console.log(`${ok ? 'ok   ' : 'FAIL '} ${what}`); if (!ok) failed++ }
/** Asks again until it is so, or `seconds` pass. */
async function soon(ask, seconds = 20) {
    for (const end = Date.now() + seconds * 1000; ;) {
        const answer = await Promise.resolve().then(ask).catch(() => false)
        if (answer || Date.now() > end) return !!answer
        await new Promise((r) => setTimeout(r, 250))
    }
}

const code = await _electron.launch({ executablePath: app, args: [...profile, ...(process.platform === 'linux' ? ['--no-sandbox'] : []), join(work, 'project')] })
let win
try {
    win = await code.firstWindow()
    win.setDefaultTimeout(10_000)
    await win.locator('.monaco-workbench').waitFor({ timeout: 40_000 })
    const shot = (name) => win.screenshot({ path: join(out, `${name}.png`) })
    const saved = () => readFileSync(page, 'utf8')
    const open = async (file) => {
        // until VS Code has read the folder, the file is not in the list
        await soon(async () => {
            await win.keyboard.press('ControlOrMeta+p')
            await win.locator('.quick-input-widget input').first().fill(file)
            const row = win.locator('.quick-input-list .monaco-list-row', { hasText: file }).first()
            try { await row.click({ timeout: 2000 }); return true } catch { await win.keyboard.press('Escape'); return false }
        }, 40)
    }

    await open('orders.yaml')
    let editor
    check('the visual editor opens', await soon(async () => {
        for (const frame of win.frames()) if (await frame.locator('mateu-visual-editor').count()) { editor = frame; return true }
    }, 40))
    const canvas = editor.locator('editor-canvas')
    check('and shows the page', await soon(async () => await canvas.getByText('Hello from the harness').count()))
    await shot('1-open')

    await editor.getByRole('button', { name: /^Actions/ }).click()
    await editor.getByRole('button', { name: '+ Flow' }).click()
    check('a question is asked inside the editor', await soon(async () => await editor.locator('.ask input').count()))
    await win.keyboard.type('goHome')
    await win.keyboard.press('Enter')
    await soon(async () => !await editor.locator('.ask input').count())
    await win.keyboard.press('ControlOrMeta+s')
    check('what it adds is saved, and the rest of the file is as it was',
        await soon(() => saved().startsWith(before) && saved().includes('- id: goHome')))
    await editor.getByRole('button', { name: 'Undo' }).first().click()
    await win.keyboard.press('ControlOrMeta+s')
    check('undo gives the file back', await soon(() => saved() === before))

    await editor.getByRole('tab', { name: 'Play' }).click()
    check('Play runs the page', await soon(async () => await editor.locator('mount-play').getByText('Hello from the harness').count()))
    await shot('2-play')
    await editor.getByRole('tab', { name: 'Board' }).click()
    check('the board has its card', await soon(async () => await editor.locator('mount-board').getByText('orders.yaml').count()))
    await shot('3-board')
    await editor.getByRole('tab', { name: 'Edit' }).click()

    writeFileSync(page, before.replace('Hello from the harness', 'Edited outside'))
    check('a change made outside is drawn', await soon(async () => await canvas.getByText('Edited outside').count()))

    await open('booking.yaml')
    let bound
    await soon(async () => {
        for (const frame of win.frames()) if (await frame.locator('mateu-visual-editor').getByText('booking.yaml').count()) { bound = frame; return true }
    }, 40)
    await bound.getByRole('button', { name: /^Sync/ }).click()
    check('the editor reaches the running app', await soon(async () => await bound.locator('.sync-row', { hasText: 'arrival' }).count()))
    await shot('4-sync')

    await open('typo.yaml')
    check('a type that does not exist is marked in the text', await soon(async () => await win.locator('.squiggly-error, .squiggly-warning').count(), 40))
    await shot('5-text')

    // the two buttons of the title bar, on a file that opens as text
    await win.getByRole('button', { name: 'Open in the Visual Editor' }).first().click()
    check('a button opens the visual editor', await soon(async () => await win.getByRole('button', { name: 'Open as Text' }).count(), 40))
    check('in the same tab', await soon(async () => await win.locator('.tab', { hasText: 'typo.yaml' }).count() === 1))
    await shot('6-button')
    await win.getByRole('button', { name: 'Open as Text' }).first().click()
    check('and another goes back to the text', await soon(async () => await win.getByRole('button', { name: 'Open in the Visual Editor' }).count(), 40))
} catch (e) {
    failed++
    console.log(`FAIL  ${e.stack ?? e}`)
    await win?.screenshot({ path: join(out, 'failure.png') }).catch(() => {})
} finally {
    await code.close().catch(() => {})
    backend.close()
    try { rmSync(work, { recursive: true, force: true }) } catch { /* VS Code may still be writing its logs */ }
}
console.log(failed ? `${failed} failed; screenshots in ${out}` : 'all passed')
process.exit(failed ? 1 : 0)
