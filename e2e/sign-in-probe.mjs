/**
 * Built-in sign-in probe — the web client's sign-in providers in a real browser, against a page
 * that declares them (<meta name="mateu-auth">) and a MOCK OpenID provider, both served by this
 * script (no Mateu backend needed: the sync endpoint is a stub that answers 401 without the right
 * Bearer token).
 *
 *   1. two providers, no session → the chooser (a labelled dialog, one button each, focus on the first)
 *   2. picking the OIDC one → the authorize endpoint with response_type=code, PKCE S256, state, nonce
 *   3. the callback → the code is redeemed with a verifier whose S256 IS the challenge, the token is
 *      stored, the URL is clean and back on the route the user asked for, the sync call carries
 *      `Authorization: Bearer <token>`
 *   4. the token is kept in memory (3.1): no script-readable copy; a reload starts the sign-in again
 *   5. one provider + loginOnStart → straight to the IdP, no chooser
 *   7. a `bff` provider (bff-stub.mjs): HttpOnly handle, nothing script-readable, rotation, reuse revokes
 *
 * Usage (from e2e/, after `npm run copy` in apps/vaadin):
 *   node sign-in-probe.mjs [assetsDir]   (default: the vaadin-lit jar's static/ folder)
 * Exits non-zero if any check fails.
 */
import { createHash } from 'node:crypto'
import fs from 'node:fs'
import http from 'node:http'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'
import { createBffStub, runBffScenario, waitFor } from './bff-stub.mjs'

const here = path.dirname(fileURLToPath(import.meta.url))
const STATIC = path.resolve(process.argv[2] ?? path.join(here, '../backend/shared/frontend/vaadin-lit/src/main/resources/static'))
const APP_PORT = Number(process.env.APP_PORT ?? 9871)
const IDP_PORT = Number(process.env.IDP_PORT ?? 9872)
const APP = `http://127.0.0.1:${APP_PORT}`
const ISSUER = `http://127.0.0.1:${IDP_PORT}/realms/probe`

const results = []
const check = (name, pass, detail = '') => {
    results.push({ name, pass })
    console.log(`${pass ? 'PASS' : 'FAIL'}  ${name}${detail ? '  — ' + detail : ''}`)
}

// ── the mock OpenID provider ────────────────────────────────────────────────────────────────────
const idp = { authorizeRequests: [], tokenRequests: [], codes: new Map(), issued: 0, valid: new Set() }
const issue = () => {
    idp.issued += 1
    const token = 'access-' + idp.issued
    idp.valid.add(token)
    return token
}
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url')
const readBody = (rq) => new Promise((resolve) => { let s = ''; rq.on('data', (c) => { s += c }); rq.on('end', () => resolve(s)) })
const sendJson = (rs, status, body) => { rs.writeHead(status, { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' }); rs.end(JSON.stringify(body)) }

const idpServer = http.createServer(async (rq, rs) => {
    const url = new URL(rq.url, ISSUER)
    if (rq.method === 'OPTIONS') { rs.writeHead(204, { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*' }); rs.end(); return }
    if (url.pathname === '/realms/probe/.well-known/openid-configuration') {
        return sendJson(rs, 200, {
            issuer: ISSUER, authorization_endpoint: ISSUER + '/auth', token_endpoint: ISSUER + '/token', end_session_endpoint: ISSUER + '/logout',
        })
    }
    if (url.pathname === '/realms/probe/auth') {
        const q = Object.fromEntries(url.searchParams)
        idp.authorizeRequests.push(q)
        // the user "signs in" at once: back to the redirect uri with a code
        const code = 'code-' + idp.authorizeRequests.length
        idp.codes.set(code, q)
        const back = new URL(q.redirect_uri)
        back.searchParams.set('code', code)
        back.searchParams.set('state', q.state)
        back.searchParams.set('session_state', 'x')
        rs.writeHead(302, { Location: back.href })
        rs.end()
        return
    }
    if (url.pathname === '/realms/probe/token' && rq.method === 'POST') {
        const form = Object.fromEntries(new URLSearchParams(await readBody(rq)))
        idp.tokenRequests.push(form)
        if (form.grant_type === 'authorization_code') {
            const authorize = idp.codes.get(form.code)
            const challenge = createHash('sha256').update(form.code_verifier ?? '').digest('base64url')
            if (!authorize || challenge !== authorize.code_challenge || form.redirect_uri !== authorize.redirect_uri) {
                return sendJson(rs, 400, { error: 'invalid_grant' })
            }
            idp.codes.delete(form.code)
            return sendJson(rs, 200, { access_token: issue(), refresh_token: 'refresh-1', id_token: `h.${b64({ nonce: authorize.nonce })}.s`, expires_in: 300, token_type: 'Bearer' })
        }
        if (form.grant_type === 'refresh_token' && form.refresh_token === 'refresh-1') {
            return sendJson(rs, 200, { access_token: issue(), expires_in: 300, token_type: 'Bearer' })
        }
        return sendJson(rs, 400, { error: 'unsupported_grant_type' })
    }
    rs.writeHead(404); rs.end()
})

// ── the page and a stub of the sync endpoint ────────────────────────────────────────────────────
let auth = {}
const syncCalls = []
const escapeAttr = (s) => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
const indexHtml = () => fs.readFileSync(path.join(STATIC, '_index.html'), 'utf8')
    .replace('AQUIELTITULODELAPAGINA', 'Sign-in probe')
    .replace('<!-- AQUIFAVICON -->', `<meta name="mateu-auth" content="${escapeAttr(JSON.stringify(auth))}">`)
const TYPES = { '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.png': 'image/png' }

const bff = createBffStub({ origin: APP, issue: () => issue() })
const appServer = http.createServer(async (rq, rs) => {
    const url = new URL(rq.url, APP)
    if (rq.method === 'POST') rq.bodyText = await readBody(rq)
    const fromBff = bff.handle({ method: rq.method, url, headers: rq.headers })
    if (fromBff) { rs.writeHead(fromBff.status, fromBff.headers); rs.end(fromBff.body); return }
    if (rq.method === 'POST' && url.pathname.startsWith('/mateu/')) {
        const header = rq.headers.authorization ?? ''
        const token = header.replace(/^Bearer /, '')
        if (url.pathname.startsWith('/mateu/v3/sync')) syncCalls.push({ path: url.pathname, authorization: header, ok: idp.valid.has(token) })
        if (!url.pathname.startsWith('/mateu/v3/sync')) { rs.writeHead(204); rs.end(); return }
        if (!idp.valid.has(token)) return sendJson(rs, 401, { message: 'unauthorized' })
        return sendJson(rs, 200, { commands: [], messages: [], fragments: [] })
    }
    const file = path.join(STATIC, decodeURIComponent(url.pathname))
    if (url.pathname.startsWith('/assets/') && file.startsWith(STATIC) && fs.existsSync(file)) {
        rs.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] ?? 'application/octet-stream' })
        rs.end(fs.readFileSync(file))
        return
    }
    rs.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' })
    rs.end(indexHtml())
})

const listen = (server, port) => new Promise((resolve) => server.listen(port, '127.0.0.1', resolve))
await listen(idpServer, IDP_PORT)
await listen(appServer, APP_PORT)

const acme = { id: 'acme', type: 'oidc', label: 'Acme SSO', icon: 'key', issuer: ISSUER, clientId: 'mateu-ui', scopes: ['openid', 'profile', 'offline_access'] }
const github = { id: 'github', type: 'redirect', label: 'GitHub', icon: 'github', url: '/oauth2/authorization/github' }

const browser = await chromium.launch()
try {
    // 1-4: two providers
    auth = { loginOnStart: true, providers: [acme, github], logoutUrl: '/logout' }
    const context = await browser.newContext()
    const page = await context.newPage()
    await page.goto(APP + '/orders?page=2')
    const chooser = page.locator('mateu-sign-in')
    await chooser.waitFor({ timeout: 15000 })
    const buttons = chooser.locator('button.provider')
    check('two providers: the chooser shows one button each', (await buttons.count()) === 2,
        (await buttons.allTextContents()).map((s) => s.trim()).join(' | '))
    check('the chooser is a labelled modal dialog', await chooser.locator('[role="dialog"][aria-modal="true"][aria-labelledby]').count() === 1)
    const focused = await page.evaluate(() => document.querySelector('mateu-sign-in')?.shadowRoot?.activeElement?.getAttribute('data-provider'))
    check('the focus is on the first provider', focused === 'acme', String(focused))
    check('nothing was loaded before signing in', syncCalls.length === 0, `${syncCalls.length} sync calls`)
    // SHOT=<file.png>: a picture of the chooser
    if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT })

    await buttons.first().click()
    await page.waitForURL((u) => u.pathname === '/orders', { timeout: 15000 })
    await waitFor(() => syncCalls.some((c) => c.authorization === 'Bearer access-1'))
    const authorize = idp.authorizeRequests[0] ?? {}
    check('authorize: code flow + PKCE S256 + state + nonce + redirect uri = the mount root',
        authorize.response_type === 'code' && authorize.code_challenge_method === 'S256' && /^[\w-]{43}$/.test(authorize.code_challenge ?? '')
        && !!authorize.state && !!authorize.nonce && authorize.redirect_uri === APP + '/' && authorize.client_id === 'mateu-ui'
        && authorize.scope === 'openid profile offline_access', JSON.stringify(authorize))
    const exchange = idp.tokenRequests.find((r) => r.grant_type === 'authorization_code')
    check('the code was redeemed with the matching verifier', !!exchange && idp.issued >= 1)
    check('the URL is back on the route asked for, without code/state', new URL(page.url()).search === '?page=2', page.url())
    // the default store is memory (authToken.ts, 3.1): nothing a script injected later could read
    const kept = await page.evaluate(() => ({ cookie: document.cookie, local: JSON.stringify({ ...localStorage }), session: JSON.stringify({ ...sessionStorage }) }))
    check('XSS check: no token in document.cookie, localStorage or sessionStorage (memory by default)',
        !/access-|refresh-/.test(kept.cookie + kept.local + kept.session), JSON.stringify(kept))
    check('no __mateu_auth_token cookie is written', !(await context.cookies(APP)).some((c) => c.name === '__mateu_auth_token'))
    await page.waitForFunction(() => true)
    await new Promise((r) => setTimeout(r, 1500))
    check('the sync call carries the Bearer token', syncCalls.some((c) => c.authorization === 'Bearer access-1'), JSON.stringify(syncCalls.slice(0, 3)))

    // 4: memory keeps nothing across a reload: the page signs in again before loading anything
    // (a `bff` provider is what survives a reload — scenario 7)
    idp.valid.delete('access-1')
    syncCalls.length = 0
    const authorizedBefore = idp.authorizeRequests.length
    await page.reload()
    await new Promise((r) => setTimeout(r, 2500))
    const asked = (await page.locator('mateu-sign-in').count()) > 0 || idp.authorizeRequests.length > authorizedBefore
    check('after a reload the token is gone: the sign-in starts again', asked)
    check('…and no request went out with the revoked token', !syncCalls.some((c) => c.authorization === 'Bearer access-1'), JSON.stringify(syncCalls.map((c) => c.authorization)))
    await context.close()

    // 5: one provider → straight to it
    auth = { loginOnStart: true, providers: [acme] }
    idp.authorizeRequests.length = 0
    const direct = await browser.newContext()
    const page2 = await direct.newPage()
    syncCalls.length = 0
    await page2.goto(APP + '/reports')
    await waitFor(() => syncCalls.some((c) => c.ok))
    check('one provider: straight to the IdP, no chooser', idp.authorizeRequests.length === 1 && new URL(page2.url()).pathname === '/reports', page2.url())
    await direct.close()

    // 6: the redirect provider
    auth = { loginOnStart: true, providers: [acme, github] }
    const redirect = await browser.newContext()
    const page3 = await redirect.newPage()
    await page3.goto(APP + '/orders')
    // the URL the browser was SENT to: once there, this probe's server answers with the app's page,
    // which drops the login flow's ?continue (routeQuery.ts) as soon as it boots — so page.url()
    // read after the navigation races the boot
    const sentTo = page3.waitForRequest((r) => r.isNavigationRequest() && new URL(r.url()).pathname === '/oauth2/authorization/github', { timeout: 15000 })
    await page3.locator('mateu-sign-in button.provider').nth(1).click()
    const redirectUrl = (await sentTo).url()
    check('a redirect provider goes to its url with continue=', new URL(redirectUrl).searchParams.get('continue') === APP + '/orders', redirectUrl)
    await redirect.close()

    // 7: a bff provider — the server keeps the refresh token; the page, an access token in memory
    await runBffScenario({ newContext: () => browser.newContext(), app: APP, setAuth: (a) => { auth = a }, syncCalls, bff, check })
} catch (error) {
    check('the probe ran to the end', false, String(error?.stack ?? error))
} finally {
    await browser.close()
    idpServer.close()
    appServer.close()
}

const failed = results.filter((r) => !r.pass)
console.log(`\n${results.length - failed.length}/${results.length} checks passed`)
process.exit(failed.length ? 1 : 0)
