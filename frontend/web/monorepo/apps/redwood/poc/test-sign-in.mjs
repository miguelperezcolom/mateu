// The built-in sign-in (signIn.mjs): the flows against a fake page and IdP, the chooser's DOM, and
// the 401 path through resilience.mjs. Run: node test-sign-in.mjs (npm test runs it).
import './test-locale.mjs' // first: off English the suite reruns in English (see the module)
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { makeDom, FakeEvent } from './test-harness-dom.mjs'
import {
  bootSignIn, completeSignInCallback, oidcAuthorizeUrlOf, oidcCallbackOf, oidcEndpointAllowed, oidcJwtClaims,
  pkceChallengeOf, readSignInConfig, readSignInSession, redirectProviderUrlOf, refreshSignIn, resetSignIn,
  setSignInEnv, showSignInChooser, signInConfigOf, signInGlyphOf, signOut, signOutAvailable, storedSignInToken,
  withSignOutAction, withoutOidcCallback, oidcRedirectUriOf, SIGN_OUT_ACTION, bffEndpointOf, bffLoginUrlOf,
} from './signIn.mjs'
import { askForReauthentication } from './resilience.mjs'
import { configureTokenStore, resetTokenStore } from './authStore.mjs'
import { accountMenuOf, headerAccountControl, userInitialsOf, userPictureOf } from './userMenu.mjs'
import { reduceContexts } from './reduceContexts.mjs'
import { chromeText, FULL_LANGUAGES } from './i18n.mjs'

let passed = 0
const queue = []
const test = (name, fn) => queue.push({ name, fn })

class MemoryStorage {
  constructor() { this.map = new Map() }
  getItem(k) { return this.map.has(k) ? this.map.get(k) : null }
  setItem(k, v) { this.map.set(k, String(v)) }
  removeItem(k) { this.map.delete(k) }
  clear() { this.map.clear() }
}
globalThis.localStorage = new MemoryStorage()
globalThis.sessionStorage = new MemoryStorage()

const ISSUER = 'https://idp.example/realms/acme'
const DISCOVERY = { issuer: ISSUER, authorization_endpoint: ISSUER + '/auth', token_endpoint: ISSUER + '/token', end_session_endpoint: ISSUER + '/logout' }
const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
const idToken = (claims) => 'h.' + Buffer.from(JSON.stringify(claims)).toString('base64url') + '.s'
const acme = { id: 'acme', type: 'oidc', label: 'Acme', issuer: ISSUER, clientId: 'ui' }
const github = { id: 'github', type: 'redirect', label: 'GitHub', icon: 'github', url: '/oauth2/authorization/github' }

/** A page with the meta, a fake IdP and recorded side effects. */
const page = (auth, { href = 'https://app.example/orders?page=2', choose, tokenAnswer } = {}) => {
  const { doc } = makeDom()
  const meta = doc.createElement('meta')
  meta.setAttribute('name', 'mateu-auth')
  meta.setAttribute('content', JSON.stringify(auth))
  doc.head.appendChild(meta)
  const state = { href, assigned: [], replaced: [], tokenRequests: [] }
  setSignInEnv({
    href: () => state.href,
    assign: (url) => state.assigned.push(url),
    replaceUrl: (url) => { state.replaced.push(url); state.href = new URL(url, state.href).href },
    fetch: async (url, init) => {
      if (url.endsWith('/.well-known/openid-configuration')) return json(DISCOVERY)
      if (url === DISCOVERY.token_endpoint) {
        state.tokenRequests.push(Object.fromEntries(new URLSearchParams(init.body)))
        return (tokenAnswer || (() => json({ access_token: 'access-1', refresh_token: 'refresh-1', id_token: idToken({ nonce: 'no' }), expires_in: 300 })))()
      }
      return json({}, 404)
    },
    now: () => 1000000,
    choose: choose || (async () => null),
  })
  return { doc, state }
}
const reset = (storage = 'cookie') => {
  resetSignIn()
  resetTokenStore()
  // these pin the oidc/redirect flows over the (deprecated) cookie layout; the bff ones run on the default, memory
  if (storage) configureTokenStore({ storage })
  localStorage.clear()
  sessionStorage.clear()
}

test('the meta is read; nothing to do without one', async () => {
  const { doc } = makeDom()
  assert.equal(readSignInConfig(doc), null)
  assert.equal(await bootSignIn('', doc), true)
  assert.equal(signOutAvailable(), false)
  assert.equal(signInConfigOf({ providers: [{ id: 'x', type: 'oidc', issuer: 'https://i/', clientId: 'c', scopes: 'openid email' }] }).providers[0].issuer, 'https://i')
})

test('PKCE S256 (RFC 7636 appendix B) and the authorize url', async () => {
  assert.equal(await pkceChallengeOf('dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk'), 'E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM')
  const url = new URL(oidcAuthorizeUrlOf(ISSUER + '/auth', { clientId: 'ui', redirectUri: 'https://app/', scopes: ['openid'], state: 's', nonce: 'n', codeChallenge: 'c' }))
  assert.equal(url.searchParams.get('code_challenge_method'), 'S256')
  assert.equal(url.searchParams.get('response_type'), 'code')
  assert.equal(oidcEndpointAllowed('http://evil/token', 'http://localhost:1'), false)
  assert.equal(oidcEndpointAllowed('http://127.0.0.1:2/token', 'http://localhost:1'), true)
  assert.deepEqual(oidcJwtClaims('nope'), {})
  assert.deepEqual(oidcCallbackOf('?code=c'), undefined)
  assert.equal(withoutOidcCallback('https://app/x?a=1&code=c&state=s#h'), '/x?a=1#h')
  assert.equal(redirectProviderUrlOf({ url: 'javascript:x', continueParam: true }, 'https://app/'), undefined)
  assert.equal(oidcRedirectUriOf('/admin', 'https://app/admin/x'), 'https://app/admin/')
  assert.equal(signInGlyphOf({ icon: 'google', label: 'G' }), 'G')
  assert.equal(signInGlyphOf({ icon: 'key', label: 'A' }), '')
})

test('one oidc provider, no session: straight to the authorize endpoint (no chooser)', async () => {
  reset()
  let chosen = 0
  const { doc, state } = page({ providers: [acme] }, { choose: async () => { chosen++; return null } })
  assert.equal(await bootSignIn('', doc), false)
  assert.equal(chosen, 0)
  const url = new URL(state.assigned[0])
  assert.equal(url.origin + url.pathname, DISCOVERY.authorization_endpoint)
  assert.equal(url.searchParams.get('redirect_uri'), 'https://app.example/')
  const pending = JSON.parse(sessionStorage.getItem('__mateu_sign_in_pending'))
  assert.equal(url.searchParams.get('state'), pending.state)
  assert.equal(url.searchParams.get('code_challenge'), createHash('sha256').update(pending.codeVerifier).digest('base64url'))
  assert.equal(pending.returnTo, 'https://app.example/orders?page=2')
})

test('loginOnStart signs in at load past a left-over token that expired; one still valid is a session', async () => {
  reset(null)
  const jwt = (exp) => 'h.' + Buffer.from(JSON.stringify({ sub: 'old', exp })).toString('base64url') + '.s'
  localStorage.setItem('__mateu_auth_token', jwt(999)) // < now (1 000 000 ms)
  const { doc, state } = page({ providers: [acme] })
  assert.equal(await bootSignIn('', doc), false)
  assert.equal(state.assigned.length, 1)
  assert.equal(localStorage.getItem('__mateu_auth_token'), null)
  reset(null)
  localStorage.setItem('__mateu_auth_token', jwt(5000))
  const again = page({ providers: [acme] })
  assert.equal(await bootSignIn('', again.doc), true)
  assert.equal(again.state.assigned.length, 0)
})

test('the callback: token stored where storedToken reads it, URL back on the route', async () => {
  reset()
  sessionStorage.setItem('__mateu_sign_in_pending', JSON.stringify({ providerId: 'acme', state: 'st', nonce: 'no', codeVerifier: 'v',
    redirectUri: 'https://app.example/', returnTo: 'https://app.example/orders?page=2', tokenEndpoint: DISCOVERY.token_endpoint, createdAt: 1000000 }))
  const { doc, state } = page({ providers: [acme] }, { href: 'https://app.example/?code=the-code&state=st' })
  assert.equal(await bootSignIn('', doc), true)
  assert.equal(storedSignInToken(), 'access-1')
  // no cookies in Node: the default cookie store falls back to sessionStorage (authStore.mjs)
  assert.equal(sessionStorage.getItem('__mateu_auth_token'), 'access-1')
  assert.equal(readSignInSession().refreshToken, 'refresh-1')
  assert.deepEqual(state.replaced, ['/orders?page=2'])
  assert.equal(state.tokenRequests[0].code_verifier, 'v')
  assert.equal(signOutAvailable(), true)
  assert.deepEqual(withSignOutAction([{ actionId: 'a' }]).map((a) => a.actionId), ['a', SIGN_OUT_ACTION])
})

test('the address the page was OPENED with counts: Visual Builder takes the query off before the shell loads', async () => {
  reset()
  const before = globalThis.window
  const { doc } = makeDom()
  const meta = doc.createElement('meta')
  meta.setAttribute('name', 'mateu-auth')
  meta.setAttribute('content', JSON.stringify({ providers: [acme] }))
  doc.head.appendChild(meta)
  let nonce = ''
  const assigned = []
  const open = (address) => {
    const url = new URL(address)
    const win = {
      __mateuInitialSearch: url.search, // index.html, before the runtime starts
      location: { href: url.origin + url.pathname, assign: (u) => assigned.push(u) },
      history: { state: null, replaceState: (state, title, u) => { win.location.href = new URL(u, win.location.href).href } },
    }
    globalThis.window = win
    setSignInEnv({ now: () => 1000000, fetch: async (u) => u === DISCOVERY.token_endpoint
      ? json({ access_token: 'access-1', id_token: idToken({ nonce }) }) : json(DISCOVERY) })
    return win
  }
  try {
    open('https://app.example/orders?page=2')
    assert.equal(await bootSignIn('', doc), false)
    const pending = JSON.parse(sessionStorage.getItem('__mateu_sign_in_pending'))
    assert.equal(pending.returnTo, 'https://app.example/orders?page=2')
    nonce = pending.nonce
    const win = open('https://app.example/?code=the-code&state=' + pending.state)
    assert.equal(await bootSignIn('', doc), true)
    assert.equal(assigned.length, 1, 'the provider is asked once')
    assert.equal(win.location.href, 'https://app.example/orders?page=2')
    // what loadMateuShell opens the route with: the filters, never the provider's code
    assert.equal(win.__mateuInitialSearch, '?page=2')
  } finally {
    if (before === undefined) delete globalThis.window
    else globalThis.window = before
  }
})

test('a callback with another state is not ours; a forged nonce is refused', async () => {
  reset()
  localStorage.setItem('__mateu_auth_token', 'mine')
  const other = page({ providers: [acme] }, { href: 'https://app.example/r?code=x&state=theirs' })
  assert.equal(await completeSignInCallback(signInConfigOf({ providers: [acme] })), 'none')
  assert.equal(other.state.replaced.length, 0)
  reset()
  sessionStorage.setItem('__mateu_sign_in_pending', JSON.stringify({ providerId: 'acme', state: 'st', nonce: 'no', codeVerifier: 'v',
    redirectUri: 'https://app.example/', returnTo: 'https://app.example/', tokenEndpoint: DISCOVERY.token_endpoint, createdAt: 1000000 }))
  const shown = []
  const { doc } = page({ providers: [acme] }, {
    href: 'https://app.example/?code=c&state=st', tokenAnswer: () => json({ access_token: 'a', id_token: idToken({ nonce: 'forged' }) }),
    choose: async (o) => { shown.push(o); return null },
  })
  assert.equal(await bootSignIn('', doc), false)
  assert.equal(storedSignInToken(), null)
  assert.match(shown[0].message, /did not work/)
})

test('several providers: the chooser; a redirect provider with continue=', async () => {
  reset()
  const { doc, state } = page({ providers: [acme, github] }, { choose: async (o) => o.providers[1] })
  assert.equal(await bootSignIn('', doc), false)
  assert.equal(state.assigned[0], 'https://app.example/oauth2/authorization/github?continue=https%3A%2F%2Fapp.example%2Forders%3Fpage%3D2')
  assert.deepEqual(readSignInSession(), { providerId: 'github', kind: 'redirect' })
})

test('an expired session is refreshed at boot; loginOnStart false loads without one', async () => {
  reset()
  localStorage.setItem('__mateu_auth_token', 'old')
  localStorage.setItem('__mateu_auth_session', JSON.stringify({ providerId: 'acme', kind: 'oidc', refreshToken: 'r0', expiresAt: 1 }))
  const { doc } = page({ providers: [acme] }, { tokenAnswer: () => json({ access_token: 'renewed' }) })
  assert.equal(await bootSignIn('', doc), true)
  assert.equal(storedSignInToken(), 'renewed')
  reset()
  const off = page({ loginOnStart: false, providers: [acme] })
  assert.equal(await bootSignIn('', off.doc), true)
  assert.equal(await refreshSignIn(signInConfigOf({ providers: [acme] })), false)
})

test('a 401 nobody claims reaches the built-in through resilience.mjs: refreshed and resent', async () => {
  reset()
  const { doc } = page({ providers: [acme, github] }, { tokenAnswer: () => json({ access_token: 'new' }) })
  globalThis.document = doc
  globalThis.CustomEvent = FakeEvent
  try {
    await bootSignIn('', doc)
    localStorage.setItem('__mateu_auth_token', 'old')
    localStorage.setItem('__mateu_auth_session', JSON.stringify({ providerId: 'acme', kind: 'oidc', refreshToken: 'r0', expiresAt: 9e12 }))
    assert.equal(await askForReauthentication(), true)
    assert.equal(storedSignInToken(), 'new')
    // no refresh token: the chooser, which the user may decline → the request fails as always
    localStorage.removeItem('__mateu_auth_session')
    let options = null
    setSignInEnv({ choose: async (o) => { options = o; return null }, fetch: async () => json({}, 404) })
    assert.equal(await askForReauthentication(), false)
    assert.equal(options.cancellable, true)
    // a page that claims the event still wins
    let claimed = 0
    const claim = (e) => { claimed++; e.preventDefault(); e.detail.retry() }
    doc.addEventListener('mateu-session-expired', claim)
    assert.equal(await askForReauthentication(), true)
    doc.removeEventListener('mateu-session-expired', claim)
    assert.equal(claimed, 1)
  } finally {
    delete globalThis.document
    delete globalThis.CustomEvent
  }
})

test('sign-out: end_session with id_token_hint, else logoutUrl', async () => {
  reset()
  localStorage.setItem('__mateu_auth_token', 't')
  localStorage.setItem('__mateu_auth_session', JSON.stringify({ providerId: 'acme', kind: 'oidc', idToken: 'idt' }))
  const a = page({ providers: [acme], logoutUrl: '/logout' })
  await bootSignIn('/admin', a.doc)
  await signOut()
  assert.equal(storedSignInToken(), null)
  const url = new URL(a.state.assigned.at(-1))
  assert.equal(url.origin + url.pathname, DISCOVERY.end_session_endpoint)
  assert.equal(url.searchParams.get('id_token_hint'), 'idt')
  assert.equal(url.searchParams.get('post_logout_redirect_uri'), 'https://app.example/admin/')
  reset()
  localStorage.setItem('__mateu_auth_session', JSON.stringify({ providerId: 'github', kind: 'redirect' }))
  const b = page({ providers: [github], logoutUrl: '/logout' })
  await bootSignIn('', b.doc)
  await signOut()
  assert.equal(b.state.assigned.at(-1), 'https://app.example/logout')
})

test('the chooser: a labelled modal dialog, focus on the first provider, Tab stays inside, Esc only when declinable', async () => {
  const { doc } = makeDom()
  const providers = signInConfigOf({ providers: [acme, github] }).providers
  const chosen = showSignInChooser(doc, { providers, cancellable: false })
  const dialog = doc.querySelector('[role="dialog"]')
  assert.equal(dialog.getAttribute('aria-modal'), 'true')
  assert.equal(doc.getElementById(dialog.getAttribute('aria-labelledby')).textContent, 'Sign in')
  const buttons = doc.querySelectorAll('button.mateu-sign-in-provider')
  assert.deepEqual(buttons.map((b) => b.textContent), ['⚿Continue with Acme', 'GContinue with GitHub'])
  assert.equal(doc.activeElement, buttons[0])
  const overlay = doc.querySelector('.mateu-sign-in')
  overlay.dispatchEvent(new FakeEvent('keydown', { key: 'Tab', bubbles: true }))
  assert.equal(doc.activeElement, buttons[1])
  overlay.dispatchEvent(new FakeEvent('keydown', { key: 'Tab', bubbles: true }))
  assert.equal(doc.activeElement, buttons[0])
  overlay.dispatchEvent(new FakeEvent('keydown', { key: 'Escape', bubbles: true }))
  assert.ok(doc.querySelector('.mateu-sign-in'), 'Esc does not dismiss at boot')
  buttons[1].click()
  assert.equal((await chosen).id, 'github')
  assert.equal(doc.querySelector('.mateu-sign-in'), null)

  const declinable = showSignInChooser(doc, { providers, cancellable: true, message: 'Signing in did not work.' })
  assert.equal(doc.querySelector('[role="alert"]').textContent, 'Signing in did not work.')
  doc.querySelector('.mateu-sign-in').dispatchEvent(new FakeEvent('keydown', { key: 'Escape', bubbles: true }))
  assert.equal(await declinable, null)
})

// ── the header's user menu (userMenu.mjs, mirror of libs/mateu infra/ui/userMenu.ts) ──────────

test('user menu: up to two initials, the first and the last word, any script', () => {
  assert.equal(userInitialsOf('Ana María López'), 'AL')
  assert.equal(userInitialsOf('miguelperezcolom'), 'M')
  assert.equal(userInitialsOf('ana.lopez@example.com'), 'AL')
  assert.equal(userInitialsOf('élodie durand'), 'ÉD')
  assert.equal(userInitialsOf('   '), '?')
  assert.equal(userInitialsOf('Иван Петров'), 'ИП')
})

test('user menu: only an http(s) picture is drawn', () => {
  assert.equal(userPictureOf({ name: 'a', picture: 'https://avatars.example/1' }), 'https://avatars.example/1')
  assert.equal(userPictureOf({ name: 'a', picture: 'javascript:alert(1)' }), undefined)
  assert.equal(userPictureOf({ name: 'a', picture: 'data:image/png;base64,AAAA' }), undefined)
  assert.equal(userPictureOf({ name: 'a' }), undefined)
})

test('user menu: the menu for a named user, the bare Sign out for an unnamed session, else nothing', () => {
  assert.equal(headerAccountControl({ name: 'Ana' }, true), 'menu')
  assert.equal(headerAccountControl({ name: 'Ana' }, false), 'menu')
  assert.equal(headerAccountControl(undefined, true), 'signOut')
  assert.equal(headerAccountControl(undefined, false), 'none')
})

test('user menu: AppDto.user reaches the shell and its projection (Sign out inside when there is a session)', () => {
  const reg = reduceContexts({ contexts: {}, stack: [], shell: null }, {
    fragments: [{ component: { type: 'ClientSide', metadata: { type: 'App', title: 'Acme', menu: [],
      user: { name: 'Ana López', email: 'ana@acme.example', picture: 'javascript:x' } }, children: [] } }],
  })
  assert.deepEqual(reg.shell.user, { name: 'Ana López', email: 'ana@acme.example', picture: 'javascript:x' })
  const menu = accountMenuOf(reg.shell, true, [{ id: 'r0', isText: true, text: 'Hi' }])
  assert.equal(menu.initials, 'AL')
  assert.equal(menu.picture, null, 'a non-http picture falls back to the initials')
  assert.equal(menu.email, 'ana@acme.example')
  assert.equal(menu.label, 'Account: Ana López')
  assert.equal(menu.signOut, true)
  assert.equal(menu.signOutLabel, 'Sign out')
  assert.equal(menu.rows.length, 1)
  assert.equal(accountMenuOf(reg.shell, false).signOut, false)
  assert.equal(accountMenuOf({ user: null }, true), null, 'nobody named: no menu (the bare Sign out instead)')
  assert.equal(accountMenuOf({ user: { name: '  ' } }, true), null)
  assert.equal(accountMenuOf(reg.shell, true, null).rows.length, 0)
})

test('user menu: its label in the six chrome languages', () => {
  const expected = { en: 'Account: Ana', es: 'Cuenta: Ana', fr: 'Compte : Ana', de: 'Konto: Ana', pt: 'Conta: Ana', it: 'Account: Ana' }
  for (const lang of FULL_LANGUAGES) assert.equal(chromeText('userMenuOf', { name: 'Ana' }, lang), expected[lang])
})

// ── bff providers: the server keeps the refresh token behind an HttpOnly cookie (signInFlow.ts twin) ──
const sso = { id: 'sso', type: 'bff', label: 'Company SSO', url: '/mateu/auth/bff/sso/login' }
const bffPage = (auth, { href = 'https://app.example/orders?page=2', refresh = () => json({ accessToken: 'bff-1', expiresIn: 300, provider: 'sso' }), choose } = {}) => {
  const { doc } = makeDom()
  const meta = doc.createElement('meta')
  meta.setAttribute('name', 'mateu-auth')
  meta.setAttribute('content', JSON.stringify(auth))
  doc.head.appendChild(meta)
  const state = { href, assigned: [], replaced: [], calls: [] }
  setSignInEnv({
    href: () => state.href,
    assign: (url) => state.assigned.push(url),
    replaceUrl: (url) => { state.replaced.push(url); state.href = new URL(url, state.href).href },
    fetch: async (url, init) => {
      state.calls.push({ url, init })
      if (url === 'https://app.example/mateu/auth/bff/refresh') return refresh()
      if (url === 'https://app.example/mateu/auth/bff/logout') return json({ endSessionUrl: 'https://idp.example/logout?x=1' })
      return json({}, 404)
    },
    now: () => 1000000,
    choose: choose || (async () => null),
  })
  return { doc, state }
}

test('bff: endpoints derive from the login url, same origin only', () => {
  assert.equal(bffEndpointOf(sso, 'refresh', 'https://app.example/x'), 'https://app.example/mateu/auth/bff/refresh')
  assert.equal(bffEndpointOf({ url: '/console/mateu/auth/bff/sso/login' }, 'logout', 'https://app.example/console/'), 'https://app.example/console/mateu/auth/bff/logout')
  assert.equal(bffEndpointOf({ url: 'https://evil.example/mateu/auth/bff/sso/login' }, 'refresh', 'https://app.example/'), undefined)
  assert.equal(new URL(bffLoginUrlOf(sso, 'https://app.example/o?p=1')).searchParams.get('returnTo'), 'https://app.example/o?p=1')
})

test('bff: boot asks the server for a token with the cookie and keeps it only in memory', async () => {
  reset(null)
  const { doc, state } = bffPage({ providers: [sso] })
  assert.equal(await bootSignIn('', doc), true)
  assert.equal(storedSignInToken(), 'bff-1')
  assert.equal(state.calls[0].init.method, 'POST')
  assert.equal(state.calls[0].init.credentials, 'include')
  assert.equal(state.calls[0].init.headers['X-Mateu-Bff'], '1')
  assert.ok(!JSON.stringify([...localStorage.map.values(), ...sessionStorage.map.values()]).includes('bff-1'))
  assert.equal(readSignInSession().kind, 'bff')
  assert.equal(state.assigned.length, 0)
})

test('bff: no session → straight to the server login with returnTo; an error coming back → the chooser', async () => {
  reset(null)
  const first = bffPage({ providers: [sso] }, { refresh: () => json({}, 401) })
  assert.equal(await bootSignIn('', first.doc), false)
  const url = new URL(first.state.assigned[0])
  assert.equal(url.pathname, '/mateu/auth/bff/sso/login')
  assert.equal(url.searchParams.get('returnTo'), 'https://app.example/orders?page=2')
  reset(null)
  const shown = []
  const back = bffPage({ providers: [sso] }, { href: 'https://app.example/orders?mateu_auth_error=access_denied', choose: async (o) => { shown.push(o); return null } })
  assert.equal(await bootSignIn('', back.doc), false)
  assert.equal(shown.length, 1)
  assert.equal(back.state.href, 'https://app.example/orders')
  assert.equal(back.state.assigned.length, 0)
})

test('bff: sign-out posts to the server and follows the end-session url it returns', async () => {
  reset(null)
  const { doc, state } = bffPage({ providers: [sso] })
  assert.equal(await bootSignIn('', doc), true)
  await signOut()
  assert.equal(state.calls.at(-1).url, 'https://app.example/mateu/auth/bff/logout')
  assert.equal(storedSignInToken(), null)
  assert.equal(state.assigned.at(-1), 'https://idp.example/logout?x=1')
})

for (const { name, fn } of queue) {
  try {
    await fn()
    passed++
  } catch (e) {
    console.error('✗ ' + name)
    console.error(e)
    process.exit(1)
  }
}
reset()
console.log(`test-sign-in: ${passed} OK`)
