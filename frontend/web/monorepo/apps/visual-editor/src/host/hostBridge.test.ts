import { describe, expect, it } from 'vitest'
import { isTrustedHostMessage, type HostWindowLike } from './hostBridge'

const ORIGIN = 'http://localhost:63342'

const topWindow = (): HostWindowLike => {
    const w = { location: { origin: ORIGIN } } as HostWindowLike & { parent: unknown }
    w.parent = w // a top-level window is its own parent
    return w
}

const framedWindow = (hostOrigin?: string): { win: HostWindowLike; parent: object } => {
    const parent = {}
    return { win: { parent, location: { origin: ORIGIN }, __mateuHostOrigin: hostOrigin }, parent }
}

describe('isTrustedHostMessage', () => {
    it('accepts what the JCEF host posts into the page itself (same window, same origin)', () => {
        const win = topWindow()
        expect(isTrustedHostMessage({ source: win, origin: ORIGIN }, win)).toBe(true)
    })

    it('refuses the same window claiming another origin', () => {
        const win = topWindow()
        expect(isTrustedHostMessage({ source: win, origin: 'https://evil.example' }, win)).toBe(false)
    })

    it('refuses messages from other windows: an opener, a sibling iframe, a popup', () => {
        const win = topWindow()
        expect(isTrustedHostMessage({ source: {}, origin: ORIGIN }, win)).toBe(false)
        expect(isTrustedHostMessage({ source: null, origin: ORIGIN }, win)).toBe(false)
        expect(isTrustedHostMessage({ source: {}, origin: 'https://evil.example' }, win)).toBe(false)
    })

    it('accepts the embedding parent frame only from an expected origin', () => {
        const { win, parent } = framedWindow()
        expect(isTrustedHostMessage({ source: parent, origin: 'vscode-webview://abc123' }, win)).toBe(true)
        expect(isTrustedHostMessage({ source: parent, origin: ORIGIN }, win)).toBe(true)
        expect(isTrustedHostMessage({ source: parent, origin: 'https://evil.example' }, win)).toBe(false)
    })

    it('accepts VS Code, which sets window.parent = window: by the origin of its webview', () => {
        const own = 'vscode-webview://1lk7ho4u'
        const win = { location: { origin: own } } as HostWindowLike & { parent: unknown }
        win.parent = win
        expect(isTrustedHostMessage({ source: {}, origin: own }, win)).toBe(true)
        expect(isTrustedHostMessage({ source: {}, origin: 'vscode-webview://another' }, win)).toBe(false)
        expect(isTrustedHostMessage({ source: {}, origin: 'http://127.0.0.1:50543' }, win)).toBe(false)
    })

    it('accepts a parent origin the host declared', () => {
        const { win, parent } = framedWindow('https://ide.example')
        expect(isTrustedHostMessage({ source: parent, origin: 'https://ide.example' }, win)).toBe(true)
        expect(isTrustedHostMessage({ source: parent, origin: 'https://other.example' }, win)).toBe(false)
    })
})

describe('MessageHost project files', () => {
    // node env: just enough of `window` for the constructor
    const setup = () => {
        const g = globalThis as unknown as { window?: unknown }
        const previous = g.window
        g.window = { addEventListener: () => {}, location: { origin: ORIGIN } }
        let deliver: (e: { data: unknown }) => void = () => {}
        const posted: unknown[] = []
        const channel = {
            postMessage: (m: unknown) => posted.push(m),
            addEventListener: (_t: string, cb: (e: { data: unknown }) => void) => { deliver = cb },
        }
        // imported lazily so `window` exists when the module's class is constructed
        return { channel, posted, deliver: (d: unknown) => deliver({ data: d }), restore: () => { g.window = previous } }
    }

    it('answers listFiles with the host\'s reply', async () => {
        const { MessageHost } = await import('./hostBridge')
        const t = setup()
        try {
            const host = new MessageHost(t.channel as never)
            const files = host.listFiles()
            t.deliver({ type: 'files', files: [{ path: 'welcome.yaml', content: 'type: VerticalLayout' }] })
            expect(await files).toEqual([{ path: 'welcome.yaml', content: 'type: VerticalLayout' }])
        } finally { t.restore() }
    })

    it('hands files pushed later (a page created while open, a late reply) to onFilesChanged', async () => {
        const { MessageHost } = await import('./hostBridge')
        const t = setup()
        try {
            const host = new MessageHost(t.channel as never)
            const seen: string[][] = []
            host.onFilesChanged((files) => seen.push(files.map((f) => f.path)))
            t.deliver({ type: 'files', files: [{ path: 'welcome.yaml', content: '' }] })
            t.deliver({ type: 'files', files: [{ path: 'welcome.yaml', content: '' }, { path: 'about.yaml', content: '' }] })
            expect(seen).toEqual([['welcome.yaml'], ['welcome.yaml', 'about.yaml']])
        } finally { t.restore() }
    })

    const HERO = { path: 'src/main/resources/static/img/hero.jpg', url: '/img/hero.jpg', thumb: '/__mateu-images/t/x' }

    it('asks for the project images and keeps only well-formed entries', async () => {
        const { MessageHost } = await import('./hostBridge')
        const t = setup()
        try {
            const host = new MessageHost(t.channel as never)
            const images = host.listImages()
            expect(t.posted).toContainEqual({ type: 'listImages' })
            t.deliver({ type: 'images', images: [HERO, { url: 42 }, null, { url: '/a.png', thumb: 'data:x', src: 'http://h/a.png' }] })
            expect(await images).toEqual([HERO, { path: '/a.png', url: '/a.png', thumb: 'data:x', src: 'http://h/a.png' }])
        } finally { t.restore() }
    })

    it('hands later image pushes (a file added or changed) to onImagesChanged', async () => {
        const { MessageHost } = await import('./hostBridge')
        const t = setup()
        try {
            const host = new MessageHost(t.channel as never)
            const seen: string[][] = []
            host.onImagesChanged((images) => seen.push(images.map((i) => i.url)))
            t.deliver({ type: 'images', images: [HERO] })
            t.deliver({ type: 'images', images: [] })
            expect(seen).toEqual([['/img/hero.jpg'], []])
        } finally { t.restore() }
    })

    it('addImage resolves to the copied image, or undefined when the author cancels', async () => {
        const { MessageHost } = await import('./hostBridge')
        const t = setup()
        try {
            const host = new MessageHost(t.channel as never)
            const added = host.addImage()
            expect(t.posted).toContainEqual({ type: 'addImage' })
            t.deliver({ type: 'imageAdded', image: HERO })
            expect(await added).toEqual(HERO)
            const cancelled = host.addImage()
            t.deliver({ type: 'imageAdded' })
            expect(await cancelled).toBeUndefined()
        } finally { t.restore() }
    })
})

describe('the board writes other files of the mount', () => {
    it('posts writeFile for a YAML path under specs/ui (null deletes), and refuses anything else', async () => {
        const g = globalThis as unknown as { window?: unknown }
        const previous = g.window
        g.window = { addEventListener: () => {}, location: { origin: ORIGIN } }
        try {
            const { MessageHost, isWritablePath } = await import('./hostBridge')
            const posted: unknown[] = []
            const host = new MessageHost({ postMessage: (m: unknown) => posted.push(m), addEventListener: () => {} } as never)
            host.writeFile('routes.yaml', 'type: Routes\n')
            host.writeFile('archive.yaml', null)
            host.writeFile('../pom.xml', 'x')
            host.writeFile('/etc/passwd.yaml', 'x')
            expect(posted.filter((m) => (m as { type: string }).type === 'writeFile')).toEqual([
                { type: 'writeFile', path: 'routes.yaml', content: 'type: Routes\n' },
                { type: 'writeFile', path: 'archive.yaml', content: null },
            ])
            expect(isWritablePath('sales/orders.yml')).toBe(true)
            expect(isWritablePath('a/../../x.yaml')).toBe(false)
            expect(isWritablePath('x.json')).toBe(false)
        } finally { g.window = previous }
    })
})

describe('imagesOf', () => {
    it('drops anything that is not an image entry', async () => {
        const { imagesOf } = await import('./hostBridge')
        expect(imagesOf(undefined)).toEqual([])
        expect(imagesOf([{ url: '/a.png' }, { thumb: 'x' }])).toEqual([])
    })
})
