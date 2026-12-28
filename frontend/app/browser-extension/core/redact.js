// Credentials never reach the panel: every request and answer passes through here BEFORE it is stored,
// so nothing the panel shows, filters or copies can contain one. When in doubt, it hides.

export const HIDDEN = '••• hidden'

// A field name is split into words (accessToken, access_token, X-Api-Key → access, token / x, api, key), so
// "pin" is hidden and "pinned" is not.
const SECRET_WORDS = new Set([
  'password', 'passwords', 'passwd', 'passphrase', 'passcode', 'pass', 'pwd', 'pw', 'secret', 'secrets',
  'token', 'tokens', 'jwt', 'bearer', 'auth', 'authorization', 'authentication', 'credential', 'credentials',
  'cookie', 'cookies', 'otp', 'totp', 'mfa', 'pin', 'cvv', 'cvc', 'csrf', 'xsrf', 'nonce', 'apikey', 'sid',
  'jsessionid', 'seal', 'seals', 'signature', 'proof',
  'contraseña', 'contrasena', 'clave', 'passwort', 'kennwort', 'senha',
])
const SECRET_PAIRS = [['api', 'key'], ['access', 'key'], ['private', 'key'], ['secret', 'key'], ['encryption', 'key'],
  ['session', 'id'], ['session', 'key'], ['one', 'time'], ['verification', 'code'], ['security', 'code'], ['recovery', 'code'], ['step', 'up']]
const JOINED = /(password|passwd|passphrase|secret|token|apikey|authorization|credential|contrase[nñ]a)/i

const wordsOf = (name) => String(name)
  .replace(/([\p{Ll}\d])(\p{Lu})/gu, '$1 $2').replace(/(\p{Lu})(\p{Lu}\p{Ll})/gu, '$1 $2')
  .toLowerCase().split(/[^\p{L}\d]+/u).filter(Boolean)

/** True when a value under this name must not be shown. */
export function isSecretName(name) {
  if (name === undefined || name === null || name === '') return false
  const words = wordsOf(name)
  if (words.some((w) => SECRET_WORDS.has(w))) return true
  if (JOINED.test(String(name))) return true
  return SECRET_PAIRS.some(([a, b]) => words.some((w, i) => w === a && words[i + 1] === b))
}

const JWT = /\beyJ[\w-]{5,}\.[\w-]{5,}(?:\.[\w-]*){0,3}/g
const SCHEME = /\b(Bearer|Basic|Digest|Negotiate)\s+[\w.~+/=-]{8,}/gi
const URL_LOGIN = /\b([a-z][a-z0-9+.-]*:\/\/)[^\s/@:]*:[^\s/@]+@/gi
// name=value inside a text (a link's query, a form body): the names are judged as field names are
const PAIR = /([\p{L}\d_.-]+)=([^&\s"'<>;]+)/gu

/** A text with anything that looks like a credential taken out. */
export function redactText(text) {
  return text
    .replace(JWT, HIDDEN)
    .replace(SCHEME, (_, scheme) => `${scheme} ${HIDDEN}`)
    .replace(URL_LOGIN, (_, protocol) => `${protocol}${HIDDEN}@`)
    .replace(PAIR, (all, name) => (isSecretName(name) || /^(code|sig)$/i.test(name) ? `${name}=${HIDDEN}` : all))
}

/** Whether a value shown is the real one, whole: what hides something cannot be edited. */
export const isWhole = (value) => !(JSON.stringify(value) ?? '').includes(HIDDEN)

const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v)
const NAME_KEYS = ['name', 'key', 'id', 'fieldId', 'header']
const VALUE_KEYS = ['value', 'initialValue', 'defaultValue', 'text', 'v']

/** The ids of the password fields a tree declares: their values are secrets whatever the field is called. */
export function passwordFieldsOf(json, found = new Set()) {
  if (Array.isArray(json)) { for (const item of json) passwordFieldsOf(item, found); return found }
  if (!isObject(json)) return found
  const isPassword = (v) => typeof v === 'string' && v.toLowerCase() === 'password'
  const meta = isObject(json.metadata) ? json.metadata : json
  if (isPassword(meta.stereotype) || isPassword(meta.dataType) || isPassword(meta.input)) {
    for (const id of [meta.fieldId, meta.id, json.id]) if (typeof id === 'string' && id) found.add(id)
  }
  for (const value of Object.values(json)) passwordFieldsOf(value, found)
  return found
}

// null, true and false say nothing about a credential, and hiding them would hide how the screen is built
const hideable = (v) => v !== null && v !== undefined && v !== '' && typeof v !== 'boolean'

/** A copy of `json` without credentials. `secretFields`: ids of the page's password fields. */
export function redact(json, secretFields = new Set()) {
  if (typeof json === 'string') return redactText(json)
  if (Array.isArray(json)) return json.map((item) => redact(item, secretFields))
  if (!isObject(json)) return json
  const secret = (name) => typeof name === 'string' && (secretFields.has(name) || secretFields.has(name.split('.').pop()) || isSecretName(name))
  // {name: "Authorization", value: "…"}: the secret's name is a value here
  const pairIsSecret = NAME_KEYS.some((k) => secret(json[k]))
  const out = {}
  for (const [key, value] of Object.entries(json)) {
    const hide = hideable(value) && (secret(key) || (pairIsSecret && VALUE_KEYS.includes(key)))
    const safe = hide ? HIDDEN : redact(value, secretFields)
    // defineProperty: a key called __proto__ stays a key
    Object.defineProperty(out, key, { value: safe, enumerable: true, writable: true, configurable: true })
  }
  return out
}
