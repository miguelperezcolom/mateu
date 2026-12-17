/**
 * A stand-in for the server half of a `bff` sign-in provider (Mateu 3.1: the server is the OIDC
 * client and keeps the refresh token; the browser holds only an opaque handle in an HttpOnly cookie
 * and a short-lived access token in memory), for the sign-in probes that run without a backend.
 *
 * It follows the contract the Java/TS/Python/.NET endpoints implement (doc: java-user-manual/advanced/
 * token-storage): GET <prefix>/mateu/auth/bff/<id>/login?returnTo= sets the handle and goes back;
 * POST …/refresh (X-Mateu-Bff: 1, same Origin) answers {accessToken, expiresIn, provider} and
 * ROTATES the handle; presenting a superseded handle after the grace window is a REUSE: the whole
 * family is revoked; POST …/logout revokes it.
 */
import { randomBytes } from 'node:crypto'

export const BFF_COOKIE = 'mateu_bff'
const PREFIX = '/mateu/auth/bff'

export function createBffStub({ origin, issue, graceMs = 1000, now = () => Date.now() }) {
    const families = new Map() // id → { current, previous, rotatedAt, revoked }
    const byHandle = new Map() // handle → family id
    const log = { logins: 0, refreshes: [], reuse: 0, logouts: 0 }
    const handle = () => randomBytes(16).toString('base64url')
    const cookie = (value, maxAge) =>
        `${BFF_COOKIE}=${value}; Path=${PREFIX}; HttpOnly; SameSite=Strict${maxAge === 0 ? '; Max-Age=0' : '; Max-Age=43200'}`
    const cookieOf = (header) => (header ?? '').split(/;\s*/).map((c) => c.split('=')).find(([k]) => k === BFF_COOKIE)?.[1]
    const json = (status, body, setCookie) => ({
        status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...(setCookie ? { 'Set-Cookie': setCookie } : {}) }, body: JSON.stringify(body),
    })
    const revoke = (fam) => { fam.revoked = true; byHandle.delete(fam.current); if (fam.previous) byHandle.delete(fam.previous) }

    /** The answer for a request to the bff endpoints, or null when it is not one. */
    function handle_({ method, url, headers }) {
        if (!url.pathname.startsWith(PREFIX + '/')) return null
        const op = url.pathname.slice(PREFIX.length + 1)
        if (method === 'GET' && /^[\w-]+\/login$/.test(op)) {
            log.logins++
            const returnTo = url.searchParams.get('returnTo') ?? origin + '/'
            const target = new URL(returnTo, origin).origin === origin ? returnTo : origin + '/'
            const id = handle()
            const h = handle()
            families.set(id, { current: h, previous: null, rotatedAt: 0, revoked: false })
            byHandle.set(h, id)
            return { status: 302, headers: { Location: target, 'Set-Cookie': cookie(h) }, body: '' }
        }
        if (method !== 'POST') return { status: 405, headers: {}, body: '' }
        // CSRF: the custom header cannot be sent cross-site without a preflight; the Origin, when sent, is ours
        if (headers['x-mateu-bff'] !== '1' || (headers.origin && headers.origin !== origin)) return json(403, { error: 'forbidden' })
        const presented = cookieOf(headers.cookie)
        const fam = presented && families.get(byHandle.get(presented))
        if (op === 'logout') {
            log.logouts++
            if (fam) revoke(fam)
            return json(200, {}, cookie('', 0))
        }
        if (op !== 'refresh') return json(404, {})
        log.refreshes.push(presented ?? null)
        if (!fam || fam.revoked) return json(401, { error: 'no_session' }, cookie('', 0))
        if (presented === fam.previous) {
            if (now() - fam.rotatedAt <= graceMs) return json(200, { accessToken: issue(), expiresIn: 300, provider: 'sso' }, cookie(fam.current))
            log.reuse++
            revoke(fam)
            return json(401, { error: 'reuse_detected' }, cookie('', 0))
        }
        // the current handle: rotate
        if (fam.previous) byHandle.delete(fam.previous)
        fam.previous = fam.current
        fam.current = handle()
        fam.rotatedAt = now()
        byHandle.set(fam.current, byHandle.get(fam.previous))
        return json(200, { accessToken: issue(), expiresIn: 300, provider: 'sso' }, cookie(fam.current))
    }

    return { handle: handle_, log, families, PREFIX }
}

/**
 * The bff scenario every sign-in probe runs: sign in, the XSS check (nothing a script could read),
 * the handle rotating on every refresh, a reload that signs nobody out, and a replayed handle that
 * revokes the family.
 */
export async function runBffScenario({ newContext, app, setAuth, syncCalls, bff, check }) {
    const sso = { id: 'sso', type: 'bff', label: 'Company SSO', icon: 'key', url: '/mateu/auth/bff/sso/login' }
    setAuth({ loginOnStart: true, providers: [sso] })
    syncCalls.length = 0
    const context = await newContext()
    try {
        const page = await context.newPage()
        const consoleLines = []
        page.on('console', (m) => consoleLines.push(m.type() + ': ' + m.text()))
        await page.goto(app + '/orders?page=2')
        await waitFor(() => syncCalls.some((c) => /^Bearer access-/.test(c.authorization))).catch((e) => {
            throw new Error(e.message + ' at ' + page.url() + ' ' + JSON.stringify(bff.log) + ' ' + consoleLines.slice(-8).join(' | '))
        })
        check('bff: no session → the server login, and back on the route asked for', bff.log.logins === 1 && new URL(page.url()).pathname === '/orders', page.url())
        const jar = (await context.cookies(app + '/mateu/auth/bff/refresh')).filter((c) => c.name === BFF_COOKIE)
        check('bff: the handle is an HttpOnly, SameSite=Strict cookie scoped to /mateu/auth/bff',
            jar.length === 1 && jar[0].httpOnly && jar[0].sameSite === 'Strict' && jar[0].path === '/mateu/auth/bff', JSON.stringify(jar))
        const seen = await page.evaluate(() => ({ cookie: document.cookie, local: JSON.stringify({ ...localStorage }), session: JSON.stringify({ ...sessionStorage }) }))
        check('bff XSS check: no token or handle in document.cookie, localStorage or sessionStorage',
            !/access-|mateu_bff/.test(seen.cookie + seen.local + seen.session), JSON.stringify(seen))

        const before = jar[0].value
        const refreshes = bff.log.refreshes.length
        syncCalls.length = 0
        await page.reload()
        await waitFor(() => syncCalls.some((c) => /^Bearer access-/.test(c.authorization) && c.ok))
        const after = (await context.cookies(app + '/mateu/auth/bff/refresh')).find((c) => c.name === BFF_COOKIE)?.value
        check('bff: a reload signs nobody out — one refresh, no login', bff.log.refreshes.length > refreshes && bff.log.logins === 1)
        check('bff: the refresh rotated the handle', !!after && after !== before)

        // replay the superseded handle after the grace window → reuse → the family is revoked
        await new Promise((r) => setTimeout(r, 1500))
        await context.addCookies([{ name: BFF_COOKIE, value: before, domain: new URL(app).hostname, path: '/mateu/auth/bff', httpOnly: true, sameSite: 'Strict' }])
        await page.reload()
        await waitFor(() => bff.log.reuse === 1)
        const family = [...bff.families.values()][0]
        check('bff: a replayed handle is a reuse — the whole family is revoked (the current handle too)', family.revoked === true)
        await waitFor(() => bff.log.logins === 2)
        check('bff: after the revocation the user signs in again (a new family)', bff.families.size === 2)
    } finally {
        await context.close()
    }
}

export async function waitFor(predicate, ms = 15000) {
    const end = Date.now() + ms
    while (!predicate()) {
        if (Date.now() > end) throw new Error('timed out waiting for ' + predicate)
        await new Promise((r) => setTimeout(r, 100))
    }
}
