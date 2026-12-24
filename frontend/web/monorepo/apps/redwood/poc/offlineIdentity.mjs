// Who the OFFLINE copy of an app belongs to on this renderer: the bridge owns the token (authStore.mjs,
// hostHeaders.mjs) and tells the offline module (offline.mjs) each time it asks. The module never reads
// a storage: it kept a token memory of its own, so the two disagreed about who was signed in — a change
// one person made offline went out with the next person's token, and a token the module moved out of
// sessionStorage first left the user signed out.
import { readStoredSession, readStoredToken } from './authStore.mjs'
import { hasHostHeaderProvider, hostAuthorizes, lastHostHeadersOf } from './hostHeaders.mjs'

/** localStorage: base url → 'open' (it answers with nobody signed in) or 'signed' (people sign in). Never who. */
export const SIGN_IN_KIND_KEY = 'mateu-offline-sign-in'

const signInStorage = () => { try { return globalThis.localStorage || null } catch (e) { return null } }
/** Kept here too: a browser that blocks localStorage still knows it while the page lives. */
const signInKinds = new Map()

function rememberedSignInKinds() {
  try {
    const all = JSON.parse((signInStorage() && signInStorage().getItem(SIGN_IN_KIND_KEY)) || '{}')
    return all && typeof all === 'object' && !Array.isArray(all) ? all : {}
  } catch (e) {
    return {}
  }
}

const signInKindOf = (base) => signInKinds.get(base) || rememberedSignInKinds()[base] || null

/** 'signed' wins for good: an app with a public first screen and a sign-in is an app people sign in to. */
function noteSignInKind(base, kind) {
  const key = String(base || '')
  const known = signInKindOf(key)
  if (known === kind || known === 'signed') { signInKinds.set(key, known); return }
  signInKinds.set(key, kind)
  try { if (signInStorage()) signInStorage().setItem(SIGN_IN_KIND_KEY, JSON.stringify({ ...rememberedSignInKinds(), [key]: kind })) } catch (e) { /* blocked: this page only */ }
}

const signInBaseOf = (url) => {
  const at = String(url || '').indexOf('/mateu/')
  return at < 0 ? null : String(url).slice(0, at)
}

/** A server answered 401 to `url`: the app it belongs to asks who the user is. */
export function noteUnauthorized(url) {
  if (signInBaseOf(url) !== null) noteSignInKind(signInBaseOf(url), 'signed')
}

/** A request that named nobody was answered: until somebody signs in, this is an app without a sign-in. */
export function noteAnsweredNobody(url) {
  if (signInBaseOf(url) !== null && !readStoredSession()) noteSignInKind(signInBaseOf(url), 'open')
}

const signInBearerOf = (headers) => {
  const value = headers && (headers.Authorization || headers.authorization)
  return typeof value === 'string' && /^bearer /i.test(value) ? value.slice(7).trim() : null
}

/**
 * The identity the requests of `base` carry NOW, in the shape libs/mateu's `webOwnerOf` names an owner
 * from. `signedIn` with no readable token is "somebody, not known who": nothing is downloaded, sent or
 * shown for them.
 */
export function offlineIdentityOf(base) {
  const host = lastHostHeadersOf()
  if (hasHostHeaderProvider() || hostAuthorizes(host)) return { idToken: null, accessToken: signInBearerOf(host), issuer: null, signedIn: true, someone: hostAuthorizes(host) }
  const session = readStoredSession()
  const accessToken = readStoredToken()
  if (session || accessToken) noteSignInKind(base, 'signed')
  return {
    idToken: (session && session.idToken) || null,
    accessToken,
    issuer: (session && session.issuer) || null,
    // somebody is signed in now, whether or not the page can tell who
    someone: !!session || !!accessToken,
    // nothing answered yet, or people sign in here: not "nobody", but "not known"
    signedIn: !!session || !!accessToken || signInKindOf(String(base || '')) !== 'open',
  }
}

/** Tests: a page that knows nothing. */
export function resetOfflineIdentityForTests() {
  signInKinds.clear()
  try { if (signInStorage()) signInStorage().removeItem(SIGN_IN_KIND_KEY) } catch (e) { /* nothing kept */ }
}
