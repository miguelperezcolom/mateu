// @vitest-environment jsdom
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { parse, stringify } from 'yaml'

// Every structured editor hands the host its whole file, written from data, and the editor merges that
// into the author's text (yamlPreserve). One check per editor: an item that moves takes its comments.

const posted: any[] = []
let listener: ((e: MessageEvent) => void) | undefined
const host = {
    postMessage: (m: unknown) => posted.push(m),
    addEventListener: (_: 'message', cb: (e: MessageEvent) => void) => { listener = cb },
}
const send = (data: unknown) => listener?.(new MessageEvent('message', { data }))
const settle = async () => { for (let i = 0; i < 5; i++) await new Promise((r) => setTimeout(r, 0)) }
const lastYaml = () => posted.filter((m) => m.type === 'contentChanged').at(-1)?.yaml as string

// the first import of the editor is cold (it builds the whole bundle graph): it is done once, with
// room for a loaded machine, and every test then boots from the module cache
async function boot() {
    posted.length = 0
    ;(window as any).__mateuHost = host
    ;(window as any).__mateuBaseUrl = ''
    window.matchMedia ??= ((q: string) => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} })) as any
    const css = ((globalThis as any).CSS ??= {})
    css.escape ??= (v: string) => String(v).replace(/[^a-zA-Z0-9_-]/g, (c) => '\\' + c)
    vi.stubGlobal('fetch', vi.fn(async () => new Response('{}', { status: 404 })))
    ;(globalThis as any).ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} }
    ;(globalThis as any).IntersectionObserver ??= class { observe() {} unobserve() {} disconnect() {} }
    await import('./index')
}
beforeAll(boot, 60_000)
beforeEach(boot)
afterEach(() => {
    document.body.innerHTML = ''
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
    delete (window as any).__mateuHost
})


/** The file kinds: the editor each one opens, its save event, a hand-written file and the list that is reordered. */
const EDITORS: [tag: string, event: string, list: string, yaml: string][] = [
    ['mount-editor', 'mount-save', 'routes', 'type: UI\nbasePath: ""\nroutes:\n  # one\n  - a.yaml\n  - b.yaml # two\n'],
    ['app-editor', 'app-save', 'menu', 'type: AppShell\nmenu:\n  # one\n  - {type: RouteLink, label: A, route: a}\n  - {type: RouteLink, label: B, route: b} # two\n'],
    ['routes-editor', 'routes-save', 'routes', 'type: Routes\nroutes:\n  # one\n  - {route: a, definition: a.yaml}\n  - {route: b, definition: b.yaml} # two\n'],
    ['sources-editor', 'sources-save', 'sources', 'type: Sources\nsources:\n  # one\n  - {name: a, source: {url: /a}}\n  - {name: b, source: {url: /b}} # two\n'],
    ['actions-editor', 'actions-save', 'actions', 'type: Actions\nactions:\n  # one\n  - {id: a, steps: [{type: MarkClean}]}\n  - {id: b, steps: [{type: MarkDirty}]} # two\n'],
    ['types-editor', 'types-save', 'types', 'type: Types\ntypes:\n  # one\n  - {id: a, dataType: string}\n  - {id: b, dataType: string} # two\n'],
]

describe('an item that moves takes its comments, in every editor', () => {
    it.each(EDITORS)('<%s>', async (tag, event, list, yaml) => {
        const el = document.createElement('mateu-visual-editor') as any
        document.body.appendChild(el)
        send({ type: 'init', yaml, baseUrl: 'http://127.0.0.1:1', path: 'x.yaml' })
        await settle()
        await el.updateComplete
        const editor = el.shadowRoot.querySelector(tag) as HTMLElement
        expect(editor, tag).not.toBeNull()
        const data = parse(yaml)
        data[list].reverse()
        editor.dispatchEvent(new CustomEvent(event, { detail: { yaml: stringify(data) }, bubbles: true, composed: true }))
        await settle()
        const lines = lastYaml().split('\n').map((l) => l.trim())
        expect(parse(lastYaml())).toEqual(data)
        const at = lines.findIndex((l) => l.endsWith('# two'))
        expect(lines[at + 1]).toBe('# one')
        expect(lines[at + 2]).toMatch(/^- .*a/)
    })

    it('the page editor, across two containers', async () => {
        const el = document.createElement('mateu-visual-editor') as any
        document.body.appendChild(el)
        send({ type: 'init', path: 'p.yaml', baseUrl: 'http://127.0.0.1:1', yaml: `type: VerticalLayout
content:
  - type: HorizontalLayout
    content:
      # greets
      - {type: Text, text: Hello} # warm
      - {type: Text, text: Other}
  - type: HorizontalLayout
    content:
      - {type: Text, text: In the other}
` })
        await settle()
        await el.updateComplete
        el.shadowRoot.querySelector('.app').dispatchEvent(new CustomEvent('node-moved', { detail: { from: [0, 0], to: { parentPath: [1], index: 1 } } }))
        await settle()
        expect(lastYaml()).toContain('- {type: Text, text: In the other}\n      # greets\n      - {type: Text, text: Hello} # warm\n')
    })
})
