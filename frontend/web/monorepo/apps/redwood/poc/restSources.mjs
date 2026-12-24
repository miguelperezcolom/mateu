// REST SOURCES on the Redwood renderer — the twin of libs/mateu's restSourceCatalogue.ts +
// externalOptions.ts + restRowFilters.ts, and of the surfaces that consume them there
// (mateu-table-crud `_fetchRowsFromRest`, mateu-field's options, mateu-component `handleRestAction`).
// Nothing of that core is shared with this renderer, so every guarantee is restated here.
//
// A surface may read or write somebody else's endpoint instead of a Mateu action:
//   - a listing's `rowsSource` (its rows),
//   - a field's `optionsSource` (its options),
//   - an action's `restAction` (a write, or the route's `data:` load: the synthetic `__restdata__`).
// Each names its endpoint INLINE or BY REF to the app's catalogue (`sources.yaml`, travelling as
// AppDto.restSources or the bundle manifest's `sources`), and the surface's own declared values win
// over the entry's. The call goes either DIRECT (fetch in the browser) or PROXIED (the reserved
// `__restfetch__` server action, so no CORS and the server injects `${secret.X}`), and the choice
// is read off the RESOLVED source — a by-ref surface carries nothing but the name.
//
// SAMPLE MODE (the opt-in rule is the same everywhere): a source carrying `sample:` answers with it
// INSTEAD of calling the endpoint — only when the app metadata or a manifest says `mockSources: true`,
// or in the visual editor's canvas (editorPreview.mjs). Then a read gets a copy of the sample, a write
// succeeds with nothing persisted (null), nothing is proxied, and a listing searches, filters, sorts
// and pages the sample in memory whatever totalPath it declares.
//
// The hook into the transport is `restAnswerOf` (called by runMateuAction before anything goes to
// the server): it answers `search` on a listing with a rowsSource and any action declaring a
// restAction with an increment built here, shaped like the server's — so the reducer and the chains
// do not know the rows came from elsewhere. Field options load in `loadRestOptions` (from
// loadLookups). Pure except the default fetch, which every function takes as an argument.

import { findFirst, pageListingNodeOf, nestedListingNodesOf, nestedListingKeyOf, NESTED_LISTING_ACTION, clearNestedSelection } from './core/listing.mjs'
import { KANBAN_ACTION, kanbanKeyOf, kanbanNodesOf, kanbanItemsOf } from './core/kanban.mjs'
import { collectFields } from './core/tree.mjs'
import { pageHeaderNodeOf, RECORD_SWITCHER_OPTIONS } from './core/pageHeader.mjs'
import { declaredActionOf, LOOKUP_LOADED } from './core/rowEditor.mjs'
import { evaluateExpression, withRouteScope } from './rules.mjs'
import { underPublicBase } from './mount.mjs'
import { duplicateAnswer, isDuplicateAnswer, fetchDirect } from './resilience.mjs'
import { unconfirmedStepUpOf } from './stepUp.mjs'

// ── the catalogue ─────────────────────────────────────────────────────────────────────────────

let restCatalogue = []
let restSampleMode = false

/** Replaces the catalogue (app metadata, a bundle manifest, the editor's render message). A replace,
 *  not a merge: a stale entry surviving a deployment change is the failure the indirection removes. */
export function setRestSourceCatalogue(incoming) {
  restCatalogue = Array.isArray(incoming) ? incoming.filter((e) => e && typeof e.name === 'string') : []
}

/** The entries a RESPONSE named (`UIIncrementDto.restSources`): every response carries the entries
 *  its own components reference, because a page served with NO app shell never receives the App's
 *  catalogue and its by-ref calls could not be resolved. Merged by name; consulted only after the
 *  App's catalogue, so it only ever fills a gap (= libs/mateu addReferencedRestSources). */
const referencedRestSources = new Map()

/** Adds the entries a response references; returns the increment. */
export function adoptReferencedSources(increment) {
  const incoming = increment && increment.restSources
  if (Array.isArray(incoming)) {
    for (const e of incoming) if (e && typeof e.name === 'string') referencedRestSources.set(e.name, e)
  }
  return increment
}

/** Test hook: forget what responses named. */
export function clearReferencedSources() { referencedRestSources.clear() }

/** The entry with this name — the App's catalogue first, then what responses named — or undefined. */
export const getRestSource = (name) => (name
  ? restCatalogue.find((e) => e.name === name) || referencedRestSources.get(name)
  : undefined)

/** Everything in the catalogue — diagnostics and tests. */
export const restSourceCatalogue = () => restCatalogue

const restBlank = (v) => v === undefined || v === null || v === ''

/** A descriptor with its reference filled in from the catalogue; what the surface declares wins.
 *  An inline descriptor (or an unknown ref, warned about) comes back as declared. */
export function resolveRestSource(source) {
  if (!source || !source.ref) return source
  const entry = getRestSource(source.ref)
  if (!entry || !entry.source) {
    try { console.warn('mateu: no REST source named "' + source.ref + '" in the app\'s catalogue') } catch (e) { /* no console */ }
    return source
  }
  const from = entry.source
  return {
    ...source,
    url: restBlank(source.url) ? from.url : source.url,
    method: restBlank(source.method) ? from.method : source.method,
    headers: source.headers && Object.keys(source.headers).length > 0 ? source.headers : from.headers,
    body: restBlank(source.body) ? from.body : source.body,
    itemsPath: restBlank(source.itemsPath) ? from.itemsPath : source.itemsPath,
    valuePath: restBlank(source.valuePath) ? from.valuePath : source.valuePath,
    labelPath: restBlank(source.labelPath) ? from.labelPath : source.labelPath,
    proxy: !!(source.proxy || from.proxy),
    sample: source.sample !== undefined && source.sample !== null
      ? source.sample
      : (entry.sample !== undefined && entry.sample !== null ? entry.sample : from.sample),
  }
}

/** Turns sample mode on (or off: only the tests do). The app and a manifest only ever switch it ON. */
export function setSampleMode(on) { restSampleMode = !!on }

/** Whether sources carrying sample data answer with it. */
export const isSampleMode = () => restSampleMode

/** The sample a source answers with in sample mode; undefined when it is not answered from one. */
export function sampleOf(source) {
  if (!restSampleMode || !source) return undefined
  const resolved = resolveRestSource(source)
  return resolved && resolved.sample !== null ? resolved.sample : undefined
}

/** True when this source is answered from its sample (neither fetched nor proxied). */
export const isSampled = (source) => sampleOf(source) !== undefined

/** Whether the call goes through the Mateu server: the RESOLVED `proxy`, unless sampled. */
export const viaProxy = (source) => !!source && !!(resolveRestSource(source) || {}).proxy && !isSampled(source)

/** The dot path a column/field is read by, honouring the referenced entry's field map. */
export function pathOfField(source, fieldName) {
  const entry = getRestSource(source && source.ref)
  const mapped = entry && entry.fields ? entry.fields[fieldName] : undefined
  return mapped ? mapped : fieldName
}

/** The referenced entry's total path (the source pages server-side), or undefined. */
export const totalPathOf = (source) => {
  const entry = getRestSource(source && source.ref)
  return (entry && entry.totalPath) || undefined
}

/** The App metadata of an increment (bootstrap: a root App, or the App child of a ServerSide). */
function appMetadataOf(increment) {
  for (const f of (increment && increment.fragments) || []) {
    const c = f && f.component
    if (!c) continue
    if (c.metadata && c.metadata.type === 'App') return c.metadata
    for (const child of c.children || []) {
      if (child && child.metadata && child.metadata.type === 'App') return child.metadata
    }
  }
  return null
}

/** Adopts the catalogue an App carries (AppDto.restSources) and its sample-mode opt-in
 *  (AppDto.mockSources — only ever switches sample mode ON). Returns the increment. */
export function adoptAppSources(increment) {
  const app = appMetadataOf(increment)
  if (!app) return increment
  if (Array.isArray(app.restSources)) setRestSourceCatalogue(app.restSources)
  if (app.mockSources) setSampleMode(true)
  return increment
}

/** Adopts a static bundle's manifest: its `sources` table and its `mockSources` flag. */
export function adoptManifestSources(manifest) {
  if (!manifest) return
  const sources = manifest.sources && Array.isArray(manifest.sources.sources) ? manifest.sources.sources
    : (Array.isArray(manifest.sources) ? manifest.sources : null)
  if (sources) setRestSourceCatalogue(sources)
  if (manifest.mockSources) setSampleMode(true)
}

// ── shaping a response ────────────────────────────────────────────────────────────────────────

/** Navigates a dot path (`data.items`) into a JSON value; an empty path is identity. */
export function getByPath(obj, path) {
  if (!path) return obj
  return String(path).split('.').reduce((acc, key) => (acc != null && typeof acc === 'object' ? acc[key] : undefined), obj)
}

/** A response as options: `itemsPath` to the array, `valuePath`/`labelPath` of each item; a primitive
 *  element is its own value and label, a half-specified mapping falls back to the other half. */
export function mapItemsToOptions(json, itemsPath, valuePath, labelPath) {
  const arr = getByPath(json, itemsPath)
  if (!Array.isArray(arr)) return []
  const vp = valuePath || 'value'
  const lp = labelPath || 'label'
  return arr.map((item) => {
    if (item != null && typeof item === 'object') {
      const value = getByPath(item, vp)
      const label = getByPath(item, lp)
      return { value: value != null ? value : label, label: String(label != null ? label : (value != null ? value : '')) }
    }
    return { value: item, label: String(item) }
  })
}

/** A response as listing rows keyed by column id; `pathOf` maps a column to the path it reads. */
export function mapItemsToRows(json, itemsPath, columnIds, pathOf = (id) => id, childrenId) {
  const arr = getByPath(json, itemsPath)
  if (!Array.isArray(arr)) return []
  // A tree's rows nest their next level under `childrenId` (not a column): carried through,
  // projected the same way level after level — without it a tree kept only its roots.
  const shape = (items) => items.map((item) => {
    const row = {}
    for (const id of columnIds) row[id] = getByPath(item, pathOf(id))
    // `viewable: false` is part of the listing row contract (a tree's group node: it expands, it
    // does not open) — carried though it is no column, or a click on a group opened its route
    if (item && item[ROW_VIEWABLE] === false) row[ROW_VIEWABLE] = false
    if (childrenId) {
      const kids = getByPath(item, pathOf(childrenId))
      if (Array.isArray(kids)) row[childrenId] = shape(kids)
    }
    return row
  })
  return shape(arr)
}

/** The row field that says a row does not open (a tree's group node). */
export const ROW_VIEWABLE = 'viewable'

/** The field a tree listing (`gridLayout: tree`) nests each row's next level under. */
export const TREE_CHILDREN = 'children'

/** Rows + total of an already fetched response (shared by the direct and the proxied legs). */
export function restPageOf(json, source, columnIds, childrenId) {
  const resolved = resolveRestSource(source) || {}
  const rows = mapItemsToRows(json, resolved.itemsPath, columnIds, (id) => pathOfField(source, id), childrenId)
  const raw = getByPath(json, totalPathOf(source))
  const total = typeof raw === 'number' ? raw : Number(raw)
  return { rows, total: raw != null && Number.isFinite(total) ? total : null }
}

// ── interpolation: `${state.x}`, `${data.x}`, `${row.x}`, `${appState.x}` ──────────────────────

const REST_EXPRESSION = /\$\{([^}]*)\}/g

// a plain dotted path (`state.page`, `row['a-b']`): read directly
const REST_PLAIN_PATH = /^\s*[A-Za-z_$][\w$]*(\s*(\.\s*[A-Za-z_$][\w$]*|\[\s*['"][^'"\]]+['"]\s*\]))*\s*$/

/**
 * The value an expression names in the scope ({state, data, row, appState, appData}). A plain path is
 * read directly; anything else (`state.page ?? 0`, `state.sort?.[0]?.fieldId`, a ternary,
 * `encodeURIComponent(…)`) is EVALUATED, like libs/mateu's interpolateUrl — read as a path it came
 * out empty, so a listing's page, size, search and filters never reached its source.
 */
function restScopeValue(expr, rawScope) {
  const scope = withRouteScope(rawScope)
  if (!REST_PLAIN_PATH.test(String(expr))) return evaluateExpression(expr, scope)
  const path = String(expr).trim().replace(/\[\s*['"]([^'"\]]+)['"]\s*\]/g, '.$1')
  const parts = path.split('.').filter((p) => p !== '')
  if (!parts.length) return undefined
  let value = scope && Object.prototype.hasOwnProperty.call(scope, parts[0]) ? scope[parts[0]] : undefined
  for (const part of parts.slice(1)) value = value != null && typeof value === 'object' ? value[part] : undefined
  return value
}

/** A money value: what a `dataType: money` field holds (`{value, currency, locale}`). */
const isMoney = (v) => v != null && typeof v === 'object' && !Array.isArray(v) && 'value' in v && 'currency' in v

/** A value as the text that lands in a template: a MONEY value as its amount (its currency is
 *  `${state.price.currency}`), a LIST as JavaScript's String() — `a,b`, like libs/mateu's
 *  templateText and the servers (it was JSON here, `["a","b"]`, so a multi-select filter sent a third
 *  text) — any other object as JSON. */
const restText = (v) => (v == null ? ''
  : isMoney(v) ? restText(v.value)
    : Array.isArray(v) ? String(v)
      : typeof v === 'object' ? JSON.stringify(v) : String(v))

/** A value as JavaScript's String() converts it — what `encodeURIComponent(v)` encodes (an array
 *  as `a,b`) — but a money value as its amount. */
const jsText = (v) => (v == null ? '' : isMoney(v) ? jsText(v.value) : String(v))

const ENCODE_CALL = 'encodeURIComponent'

/**
 * The argument of an expression that is exactly ONE `encodeURIComponent(…)` call, else null
 * (`encodeURIComponent(a) + encodeURIComponent(b)` is not one) — libs/mateu's encodeCallArgument
 * and the server's TemplateInterpolator.encodeCallArgument.
 */
export function encodeCallArgument(expr) {
  const e = String(expr).trim()
  if (e.indexOf(ENCODE_CALL) !== 0) return null
  const rest = e.substring(ENCODE_CALL.length).trim()
  if (rest[0] !== '(' || rest[rest.length - 1] !== ')') return null
  let depth = 0
  let quote = ''
  for (let i = 0; i < rest.length; i++) {
    const c = rest[i]
    if (quote) {
      if (c === '\\') i++
      else if (c === quote) quote = ''
      continue
    }
    if (c === "'" || c === '"' || c === '`') quote = c
    else if (c === '(') depth++
    else if (c === ')') {
      depth--
      if (depth === 0 && i !== rest.length - 1) return null
    }
  }
  return depth === 0 ? rest.substring(1, rest.length - 1) : null
}

/** Interpolates a header or a body; `escape` maps each value (the JSON escaping of a JSON body). */
export function interpolateRest(text, scope, escape = (s) => s) {
  if (text == null || String(text).indexOf('${') < 0) return text
  return String(text).replace(REST_EXPRESSION, (all, expr) => escape(restText(restScopeValue(expr, scope))))
}

/**
 * Interpolates a url with each value encoded BY POSITION — the server's TemplateInterpolator
 * .interpolateUrl, so the direct and the proxied legs reach the same url: raw in the origin (and a
 * `${state…}` there is refused: the client state must not choose the host), a path segment in the
 * path (a dot segment refused), a query component after a literal `?`/`#`. Throws when refused.
 * An expression that is exactly one `encodeURIComponent(x)` call means `${x}`: encoded ONCE, here
 * (it used to be encoded again — `Painting%252CPhotograph`, `Sample%2520Return`).
 */
export function interpolateRestUrl(text, scope) {
  if (text == null || String(text).indexOf('${') < 0) return text
  const src = String(text)
  let out = ''
  let literal = ''
  let last = 0
  let originOpen = false
  let first = true
  REST_EXPRESSION.lastIndex = 0
  let m
  while ((m = REST_EXPRESSION.exec(src)) !== null) {
    const lit = src.slice(last, m.index)
    if (first && lit.indexOf('://') >= 0) originOpen = true
    if (originOpen) {
      const from = literal === '' ? lit.indexOf('://') + 3 : 0
      if (/[/?#]/.test(lit.substring(from))) originOpen = false
    }
    literal += lit
    out += lit
    const explicitlyEncoded = encodeCallArgument(m[1])
    const valueExpr = explicitlyEncoded != null ? explicitlyEncoded : m[1]
    const raw = restScopeValue(valueExpr, scope)
    const value = explicitlyEncoded != null ? jsText(raw) : restText(raw)
    if (originOpen || (first && lit === '')) {
      if (/^\s*(state|route)\b/.test(valueExpr)) throw new Error('A client state value cannot choose the origin of a URL: ' + src)
      out += explicitlyEncoded != null ? encodeURIComponent(value) : value
    } else if (/[?#]/.test(literal)) {
      out += encodeURIComponent(value)
    } else {
      if (value === '.' || value === '..') throw new Error('A dot segment is not a valid path value: ' + value)
      out += encodeURIComponent(value)
    }
    first = false
    last = REST_EXPRESSION.lastIndex
  }
  return out + src.slice(last)
}

/** Escapes a value for the inside of a JSON string (no surrounding quotes: the template wrote them). */
export function jsonEscape(value) {
  let out = ''
  for (const ch of String(value)) {
    switch (ch) {
      case '"': out += '\\"'; break
      case '\\': out += '\\\\'; break
      case '\n': out += '\\n'; break
      case '\r': out += '\\r'; break
      case '\t': out += '\\t'; break
      case '\b': out += '\\b'; break
      case '\f': out += '\\f'; break
      default: out += ch < ' ' ? '\\u' + ch.charCodeAt(0).toString(16).padStart(4, '0') : ch
    }
  }
  return out
}

/** Whether a request declares a JSON body (its values then need escaping). */
export function declaresJson(headers) {
  return !!headers && Object.keys(headers).some((name) => name.toLowerCase() === 'content-type'
    && String(headers[name] || '').toLowerCase().indexOf('json') >= 0)
}

// ── the direct leg ────────────────────────────────────────────────────────────────────────────

const restClone = (v) => (v === undefined ? v : JSON.parse(JSON.stringify(v)))

// a request with a ceiling and the busy state of a write, never Mateu's credentials (resilience.fetchDirect, R-6)
const defaultRestFetch = (url, init) => fetchDirect(url, init)

/**
 * Fetches a source in the browser — the single choke point of every surface (= fetchExternalJson).
 * In sample mode a sampled read answers a copy of its sample and a write null, with no network.
 * Throws on a non-2xx (the error carries `status`); a 204/205 or an empty body is null.
 */
export async function fetchRestJson(declared, scope = {}, fetchImpl = defaultRestFetch) {
  const source = resolveRestSource(declared) || {}
  const method = String(source.method || 'GET').toUpperCase()
  if (isSampled(declared)) {
    if (method !== 'GET' && method !== 'HEAD') return null
    return restClone(sampleOf(declared))
  }
  if (!source.url) throw new Error('External REST fetch has no url' + (declared && declared.ref ? ' (unknown source "' + declared.ref + '")' : ''))
  // a root-relative url is the app's own endpoint: under its public base (mount.mjs)
  const url = underPublicBase(interpolateRestUrl(source.url, scope))
  const headers = {}
  for (const k of Object.keys(source.headers || {})) headers[k] = interpolateRest(source.headers[k], scope)
  const init = { method, headers }
  if (method !== 'GET' && method !== 'HEAD' && source.body) {
    init.body = interpolateRest(source.body, scope, declaresJson(headers) ? jsonEscape : undefined)
  }
  const res = await fetchImpl(url, init)
  if (!res.ok) {
    const err = new Error('External REST fetch failed: ' + res.status)
    err.status = res.status
    // what the service said about it, for the user's toast — and the fields it names, for the form
    try {
      const text = typeof res.text === 'function' ? await res.text() : undefined
      err.detail = serviceMessageOf(text)
      err.fieldErrors = serviceFieldErrorsOf(text)
    } catch (e) { err.detail = undefined }
    throw err
  }
  if (res.status === 204 || res.status === 205) return null
  if (typeof res.text !== 'function') return res.json()
  const text = await res.text()
  return text.trim() === '' ? null : JSON.parse(text)
}

const FIELD_CONTAINERS = ['errors', 'invalid-params', 'invalidParams', 'fieldErrors', 'violations', 'detail']
const FIELD_KEYS = ['field', 'name', 'property', 'propertyPath', 'param', 'pointer', 'path', 'loc']
const FIELD_MESSAGE_KEYS = ['message', 'reason', 'detail', 'msg', 'defaultMessage', 'title']
const LOC_ROOTS = ['body', 'query', 'path', 'header', 'cookie']

/**
 * The fields a failed call's error body names (field → its first message), undefined when none:
 * `errors`, `invalid-params`, `invalidParams`, `fieldErrors`, `violations` and a `detail` LIST, the
 * first that yields any — RFC 7807/9457 and its dialects. The rule of libs/mateu fieldErrorsOf and
 * the server's ServiceFieldErrors, pinned by conformance/client/service-errors.json.
 */
export function serviceFieldErrorsOf(body) {
  let json = body
  if (typeof body === 'string') {
    const text = body.trim()
    if (text.charAt(0) !== '{') return undefined
    try { json = JSON.parse(text) } catch (e) { return undefined }
  }
  if (!json || typeof json !== 'object' || Array.isArray(json)) return undefined
  const clip = (t) => {
    // eslint-disable-next-line no-control-regex
    const clean = String(t).replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, '').replace(/\s+/g, ' ').trim()
    if (!clean) return undefined
    return clean.length > 300 ? clean.slice(0, 299) + '…' : clean
  }
  const normalized = (raw) => {
    let n = String(raw).trim()
    if (n.charAt(0) === '#') n = n.slice(1)
    if (n.charAt(0) === '/') n = n.slice(1).split('/').join('.')
    else if (n.indexOf('$.') === 0) n = n.slice(2)
    else if (n === '$') n = ''
    return n.trim() ? n : undefined
  }
  const nameOf = (node, loc) => {
    if (loc && Array.isArray(node)) {
      const parts = node.map((p) => String(p))
      if (parts.length && LOC_ROOTS.indexOf(parts[0]) >= 0) parts.shift()
      return parts.length ? parts.join('.') : undefined
    }
    return typeof node === 'string' ? normalized(node) : undefined
  }
  const read = (value) => {
    const out = {}
    const put = (f, m) => { if (f && m && !(f in out)) out[f] = m }
    if (Array.isArray(value)) {
      for (const e of value) {
        if (Object.keys(out).length >= 50) break
        if (!e || typeof e !== 'object' || Array.isArray(e)) continue
        let field
        for (const k of FIELD_KEYS) { field = nameOf(e[k], k === 'loc'); if (field) break }
        let message
        for (const k of FIELD_MESSAGE_KEYS) { if (typeof e[k] === 'string') message = clip(e[k]); if (message) break }
        put(field, message)
      }
    } else if (value && typeof value === 'object') {
      for (const key of Object.keys(value)) {
        if (Object.keys(out).length >= 50) break
        const v = value[key]
        let message
        if (typeof v === 'string') message = clip(v)
        else if (Array.isArray(v)) { for (const m of v) { if (typeof m === 'string') message = clip(m); if (message) break } }
        put(normalized(key), message)
      }
    }
    return out
  }
  for (const key of FIELD_CONTAINERS) {
    const value = json[key]
    if (value == null || (key === 'detail' && !Array.isArray(value))) continue
    const out = read(value)
    if (Object.keys(out).length) return out
  }
  return undefined
}

/** The form field a service's field name lands on: same id, else ignoring case, else dots as `a-b`. */
export function fieldErrorTargetOf(name, fieldIds) {
  if (fieldIds.indexOf(name) >= 0) return name
  const lower = String(name).toLowerCase()
  const dashed = lower.split('.').join('-')
  return fieldIds.find((id) => String(id).toLowerCase() === lower)
    || fieldIds.find((id) => String(id).toLowerCase() === dashed)
}

/**
 * What a failed REST call's error body says, for a person ("Image larger than 2 MB" rather than
 * "Request failed (HTTP 400)"): a JSON object's message / detail (RFC 7807) / error (a string, or
 * {message}) / title, else short plain text (never HTML or a list); control characters out,
 * whitespace folded, ≤ 300 characters; undefined when there is nothing to show. The same rule as
 * libs/mateu serviceMessage.ts and the server's RestProxyCalls.serviceMessageOf (the proxied leg).
 */
export function serviceMessageOf(body) {
  if (body == null) return undefined
  const clip = (t) => {
    // eslint-disable-next-line no-control-regex
    const clean = String(t).replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, '').replace(/\s+/g, ' ').trim()
    if (!clean) return undefined
    return clean.length > 300 ? clean.slice(0, 299) + '…' : clean
  }
  const fromObject = (json) => {
    if (!json || typeof json !== 'object' || Array.isArray(json)) return undefined
    for (const key of ['message', 'detail', 'error', 'title']) {
      const value = json[key]
      if (typeof value === 'string' && value.trim()) return clip(value)
      if (value && typeof value === 'object' && typeof value.message === 'string' && value.message.trim()) return clip(value.message)
    }
    return undefined
  }
  if (typeof body === 'object') return fromObject(body)
  const text = String(body).trim()
  if (!text) return undefined
  if (text.charAt(0) === '{') {
    try { return fromObject(JSON.parse(text)) } catch (e) { return undefined }
  }
  if (text.charAt(0) === '<' || text.charAt(0) === '[' || text.length > 300) return undefined
  return clip(text)
}

// ── in-memory search, filters and sort (an unpaged endpoint, or a sample) ─────────────────────

const restFilterBlank = (v) => v === undefined || v === null || v === '' || (typeof v === 'number' && Number.isNaN(v))

const restMultiValues = (raw) => {
  if (Array.isArray(raw)) return raw.map(String)
  if (typeof raw === 'string' && raw !== '') return raw.split(',').map((v) => v.trim()).filter((v) => v)
  return []
}

const restWithinRange = (cell, from, to, numeric) => {
  if (numeric) {
    const value = Number(cell)
    if (cell === '' || cell == null || Number.isNaN(value)) return false
    if (!restFilterBlank(from) && value < Number(from)) return false
    if (!restFilterBlank(to) && value > Number(to)) return false
    return true
  }
  const text = cell == null ? '' : String(cell)
  if (text === '') return false
  if (!restFilterBlank(from) && text < String(from)) return false
  if (!restFilterBlank(to) && text > String(to)) return false
  return true
}

function restMatchesFilter(row, field, state) {
  const id = field.fieldId
  if (!id) return true
  const cell = row[id]
  if (field.stereotype === 'dateRange' || field.stereotype === 'numberRange') {
    const from = state[id + '_from']
    const to = state[id + '_to']
    if (restFilterBlank(from) && restFilterBlank(to)) return true
    return restWithinRange(cell, from, to, field.stereotype === 'numberRange')
  }
  if (field.stereotype === 'multiSelect') {
    const wanted = restMultiValues(state[id])
    if (!wanted.length) return true
    return wanted.indexOf(String(cell == null ? '' : cell)) >= 0
  }
  const value = state[id]
  if (restFilterBlank(value)) return true
  if (field.dataType === 'boolean' || field.dataType === 'bool' || field.stereotype === 'checkbox' || field.stereotype === 'toggle') {
    const wanted = typeof value === 'boolean' ? value : String(value).toLowerCase() === 'true'
    const actual = typeof cell === 'boolean' ? cell : String(cell == null ? '' : cell).toLowerCase() === 'true'
    return wanted === actual
  }
  // an option list is a pick, not a prefix: "male" must not also match "female"
  if (((field.options || []).length) > 0) return String(cell == null ? '' : cell) === String(value)
  return String(cell == null ? '' : cell).toLowerCase().indexOf(String(value).toLowerCase()) >= 0
}

/** Rows reduced by the free-text search (over `columnIds`) and every declared filter (= filterExternalRows). */
export function filterRestRows(rows, columnIds, filters, state) {
  const st = state || {}
  const searchText = String(st.searchText == null ? '' : st.searchText).trim().toLowerCase()
  const declared = (filters || []).map((f) => (f && f.metadata) || f).filter((f) => f && f.fieldId)
  if (searchText === '' && !declared.length) return rows
  return rows.filter((row) => {
    if (searchText !== '' && !columnIds.some((id) => String(row[id] == null ? '' : row[id]).toLowerCase().indexOf(searchText) >= 0)) return false
    return declared.every((field) => restMatchesFilter(row, field, st))
  })
}

/** Rows sorted by `[{field|fieldId, direction}]` in order (= sortExternalRows); blanks last. */
export function sortRestRows(rows, sort) {
  const keys = (Array.isArray(sort) ? sort : [])
    .map((s) => ({ id: (s && (s.fieldId || s.field)) || '', desc: !!s && (s.direction === 'descending' || s.direction === 'desc') }))
    .filter((k) => k.id !== '')
  if (!keys.length) return rows
  const compare = (a, b) => {
    if (typeof a === 'number' && typeof b === 'number') return a - b
    return String(a).localeCompare(String(b), undefined, { sensitivity: 'base', numeric: true })
  }
  return rows.slice().sort((x, y) => {
    for (const k of keys) {
      const a = x[k.id]
      const b = y[k.id]
      // Blanks go last in BOTH directions, so they are settled before the direction flips.
      const ab = restFilterBlank(a)
      const bb = restFilterBlank(b)
      if (ab || bb) {
        if (ab === bb) continue
        return ab ? 1 : -1
      }
      const c = compare(a, b)
      if (c !== 0) return k.desc ? -c : c
    }
    return 0
  })
}

// ── the listing ───────────────────────────────────────────────────────────────────────────────

/**
 * The rows of a listing NESTED in a templated page's content (its `__nestedlisting__:<key>` OnLoad):
 * its source fetched like a page listing's first page (the record's state interpolated), answered as
 * a data-only increment that keeps them under the listing's own key — never `crud`, the page listing's.
 */
export function nestedListingAnswerOf(ctx, actionId, opts = {}) {
  const key = String(actionId).slice(NESTED_LISTING_ACTION.length)
  const node = nestedListingNodesOf(ctx && ctx.tree).find((n) => nestedListingKeyOf(n) === key)
  if (!node) return Promise.resolve(restIncrement([]))
  // its rows are re-read: what was marked on the old ones (a deleted row) no longer applies
  clearNestedSelection(key)
  return restRowsIncrement(ctx, node, { ...((ctx && ctx.state) || {}), page: 0 }, opts).then((inc) => ({
    ...inc,
    fragments: (inc.fragments || []).map((f) => ({ ...f, data: { [key]: (f.data && f.data.crud) || { page: { content: [] } } } })),
  }))
}

/**
 * Loads a LIVE kanban board's items (its rowsSource — proxied through `__restfetch__` by the board's
 * id when the source says so, direct otherwise) into ctx.data[key].items, where kanbanAtomOf draws
 * the cards from. A source that fails leaves the board with the items it had.
 */
export async function kanbanAnswerOf(ctx, actionId, opts = {}) {
  const key = String(actionId).slice(KANBAN_ACTION.length)
  const node = kanbanNodesOf(ctx && ctx.tree).find((n) => kanbanKeyOf(n.metadata, n.id) === key)
  const target = (ctx && ((ctx.tree && ctx.tree.id) || ctx.id)) || ''
  if (!node || !node.metadata.rowsSource) return restIncrement([])
  const src = node.metadata.rowsSource
  try {
    let json
    if (viaProxy(src) && opts.server) {
      const inc = await opts.server({ _sourceKind: 'rows', _sourceId: node.id || 'kanban' }, true)
      const appData = (inc && inc.appData) || {}
      if (appData._restfetchError) throw new Error('proxied kanban items failed')
      json = appData._restfetch
    } else {
      json = await fetchRestJson(src, { state: (ctx && ctx.state) || {}, data: (ctx && ctx.data) || {}, appState: opts.appState || {} }, opts.fetchImpl)
    }
    const items = kanbanItemsOf(json, (resolveRestSource(src) || {}).itemsPath)
    return restIncrement([{ targetComponentId: target, data: { [key]: { items } } }])
  } catch (e) {
    try { console.warn('mateu: kanban items fetch failed', e) } catch (ignored) { /* no console */ }
    return restIncrement([])
  }
}

/**
 * What refreshes the lists of a screen after a REST write that lands back on it: the load action
 * of each listing nested in its content when the page has no listing of its own (a `search` sent
 * there is refused: 403), else the page listing's `search` — as before.
 */
export function refreshActionsOf(ctx) {
  const tree = ctx && ctx.tree
  const nested = tree && !pageListingNodeOf(tree) ? nestedListingNodesOf(tree) : []
  return nested.length ? nested.map((n) => NESTED_LISTING_ACTION + nestedListingKeyOf(n)) : ['search']
}

/** The listing (Crud metadata) of a context's surface that reads its rows from a REST source. */
export function restListingOf(ctx) {
  // the PAGE's listing: one nested in a templated page's content is answered by nestedListingAnswerOf
  const node = ctx && ctx.tree ? pageListingNodeOf(ctx.tree) : null
  return node && node.metadata && node.metadata.rowsSource ? node : null
}

/** The fields a `rowRoute` template reads off the row (`people/${row.id}` → ['id']). */
export function rowRouteFieldsOf(template) {
  const out = []
  String(template || '').replace(/\$\{\s*row\.([A-Za-z0-9_$.]+)\s*\}/g, (all, path) => { out.push(path.split('.')[0]); return all })
  return out
}

/** What a REST row carries: the columns, the fields a column reads beside its own (a primary
 *  cell's caption and leading picture, a tooltip — not columns, so they were dropped), and what the
 *  rowRoute needs to address the record. */
export function restColumnIdsOf(md) {
  const metas = (md.columns || []).map((c) => (c && c.metadata ? { ...c.metadata, id: c.metadata.id || c.id } : c)).filter(Boolean)
  const ids = metas.map((c) => c.id).filter(Boolean)
  const add = (id) => { if (id && ids.indexOf(id) < 0) ids.push(id) }
  for (const c of metas) { add(c.captionPath); add(c.leadingPath); add(c.tooltipPath) }
  for (const id of rowRouteFieldsOf(md.rowRoute)) add(id)
  return ids
}

/** The identifier column (stable `_rowNumber` across pages), if the listing declares one. */
const restIdentifierOf = (md) => {
  const col = (md.columns || []).map((c) => (c && c.metadata) || c).find((c) => c && c.identifier)
  return col ? col.id : undefined
}

const restIncrement = (fragments, messages = [], commands = []) => ({ commands, messages, fragments })

/** The page of a listing, as the server's `search` answers it (a data-only fragment, data.crud.page). */
export function restListingPage(md, fetched, total, state, serverPaged) {
  const columnIds = restColumnIdsOf(md)
  const identifier = restIdentifierOf(md)
  // The key must be unique or oj-table draws one row per key. An identifier column names the row
  // for people (a day, a task's title) and may repeat, so a repeat gets its occurrence.
  const repeats = new Map()
  const keyOf = (row, index) => {
    if (identifier == null || row[identifier] == null) return '_row:' + index
    const value = String(row[identifier])
    const seen = repeats.get(value) || 0
    repeats.set(value, seen + 1)
    return seen ? value + '#' + seen : value
  }
  const rows = fetched.map((row, index) => ({ ...row, _rowNumber: keyOf(row, index) }))
  const st = state || {}
  const page = Number(st.page || 0)
  const serverAnswered = serverPaged && total != null
  const filtered = serverAnswered ? rows : sortRestRows(filterRestRows(rows, columnIds, md.filters, st), st.sort)
  const declaredSize = Number(md.pageSize) > 0 ? Number(md.pageSize) : Number(st.size) > 0 ? Number(st.size) : 0
  const size = declaredSize > 0 ? declaredSize : (filtered.length || 1)
  const content = serverAnswered ? filtered : filtered.slice(page * size, page * size + size)
  return { totalElements: serverAnswered ? total : filtered.length, pageSize: size, pageNumber: page, content }
}

/**
 * Answers the listing's `search`: the rows of its rowsSource — proxied through `__restfetch__`
 * (`_sourceKind: rows`) when the resolved source says so, direct otherwise; searched, filtered,
 * sorted and paged in memory unless the source pages server-side (declares a totalPath and is not
 * sampled). Resolves to the increment the reducer merges.
 */
export async function restRowsIncrement(ctx, node, componentState, opts = {}) {
  const md = node.metadata || node
  const src = md.rowsSource
  const columnIds = restColumnIdsOf(md)
  const sampled = isSampled(src)
  const serverPaged = totalPathOf(src) != null && !sampled
  const childrenId = md.gridLayout === 'tree' ? TREE_CHILDREN : undefined
  let fetched = []
  let total = null
  // the load failed: TOLD (an empty table alone reads as "no rows") — what the service said when it
  // said something (e.detail direct, _restfetchError.detail proxied), else the status
  let failure = null
  try {
    if (viaProxy(src) && opts.server) {
      const inc = await opts.server({ _sourceKind: 'rows', _sourceId: node.id || 'crud' }, true)
      const appData = (inc && inc.appData) || {}
      if (appData._restfetchError) {
        const err = new Error('proxied rows failed')
        err.status = typeof appData._restfetchError.status === 'number' ? appData._restfetchError.status : 0
        err.detail = appData._restfetchError.detail
        throw err
      }
      ;({ rows: fetched, total } = restPageOf(appData._restfetch, src, columnIds, childrenId))
    } else {
      const json = await fetchRestJson(src, { state: componentState || {}, data: (ctx && ctx.data) || {}, appState: opts.appState || {} }, opts.fetchImpl)
      ;({ rows: fetched, total } = restPageOf(json, src, columnIds, childrenId))
    }
  } catch (e) {
    try { console.warn('mateu: external rows fetch failed', e) } catch (ignored) { /* no console */ }
    fetched = []
    total = null
    const status = e && typeof e.status === 'number' ? e.status : 0
    const detail = e && typeof e.detail === 'string' && e.detail.trim() ? e.detail : null
    failure = { variant: 'error', text: detail || ('Request failed' + (status > 0 ? ' (HTTP ' + status + ')' : '')) }
  }
  const page = restListingPage(md, fetched, total, componentState, serverPaged)
  return restIncrement([{ targetComponentId: (ctx && ((ctx.tree && ctx.tree.id) || ctx.id)) || '', data: { crud: { page } } }],
    failure ? [failure] : [])
}

// ── field options ─────────────────────────────────────────────────────────────────────────────

/** The fields of a context with an optionsSource whose options are not loaded for the current url. */
export function restOptionFieldsOf(ctx, scope) {
  if (!ctx || !ctx.tree) return []
  const data = ctx.data || {}
  const out = []
  const seen = {}
  // the page header's record switcher (a YAML `recordSwitcher.optionsSource`) loads like a select:
  // into data._switcher, where pageSwitcherOf reads it when the switcher declares no options
  const header = pageHeaderNodeOf(ctx.tree)
  const sw = header && header.metadata && header.metadata.switcher
  const switcherField = sw && sw.optionsSource && !(Array.isArray(sw.options) && sw.options.length)
    ? [{ fieldId: RECORD_SWITCHER_OPTIONS, optionsSource: sw.optionsSource, switcher: true }] : []
  for (const f of collectFields(ctx.tree).concat(switcherField)) {
    if (!f.optionsSource || seen[f.fieldId]) continue
    seen[f.fieldId] = true
    const resolved = resolveRestSource(f.optionsSource) || {}
    let signature
    try { signature = (isSampled(f.optionsSource) ? 'sample:' : '') + String(interpolateRestUrl(resolved.url || resolved.ref || f.optionsSource.ref || '', scope)) } catch (e) { signature = 'refused' }
    const held = data[f.fieldId]
    if (held && held[LOOKUP_LOADED] && held.sourceSignature === signature) continue
    out.push({ field: f, signature })
  }
  return out
}

/**
 * Loads the options of every field of the context backed by an optionsSource (direct, or proxied
 * through `__restfetch__` with `_sourceKind: options`) into ctx.data[fieldId].content — where
 * optionsOf reads a select's options. Refetched only when the interpolated url changes. A source
 * that fails leaves the field with no options (and is not retried until its url changes).
 */
export async function loadRestOptions(reg, ctxId, opts = {}) {
  const ctx = reg && reg.contexts && reg.contexts[ctxId]
  if (!ctx) return reg
  const state = { ...(ctx.state || {}), ...(opts.draft || {}) }
  const scope = { state, data: ctx.data || {}, appState: opts.appState || {} }
  const pending = restOptionFieldsOf(ctx, scope)
  if (!pending.length) return reg
  const loaded = await Promise.all(pending.map(async ({ field, signature }) => {
    const src = field.optionsSource
    const resolved = resolveRestSource(src) || {}
    let content = []
    try {
      let json
      if (viaProxy(src) && field.switcher) {
        // no field on the server answers a proxied switcher source: the header keeps no switcher
        throw new Error('a proxied recordSwitcher.optionsSource is not supported on this renderer')
      } else if (viaProxy(src) && opts.server) {
        const inc = await opts.server({ _sourceKind: 'options', _sourceId: field.fieldId }, true)
        const appData = (inc && inc.appData) || {}
        if (appData._restfetchError) throw new Error('proxied options failed')
        json = appData._restfetch
      } else {
        json = await fetchRestJson(src, scope, opts.fetchImpl)
      }
      content = mapItemsToOptions(json, resolved.itemsPath, resolved.valuePath, resolved.labelPath)
    } catch (e) {
      try { console.warn('mateu: external options fetch failed', e) } catch (ignored) { /* no console */ }
    }
    return { fieldId: field.fieldId, value: { content, totalElements: content.length, sourceSignature: signature, [LOOKUP_LOADED]: true } }
  }))
  const now = reg.contexts[ctxId]
  const data = { ...(now.data || {}) }
  for (const { fieldId, value } of loaded) data[fieldId] = value
  return { ...reg, contexts: { ...reg.contexts, [ctxId]: { ...now, data } } }
}

/**
 * The app-context selectors (AppDto.contextSelectors) with the options of those backed by an
 * `optionsSource` (YAML `contextSelectors[].optionsSource`) fetched — a DIRECT source in the browser, a
 * proxied one through `opts.server(parameters)` (the app-level `_appsource` action; without it the
 * selector keeps no options). A
 * selector with declared options, or whose source fails, comes back as it was. Never throws.
 */
export async function loadContextSelectorOptions(selectors, opts = {}) {
  const scope = { state: {}, data: {}, appState: opts.appState || {} }
  return Promise.all((selectors || []).map(async (selector) => {
    const src = selector && selector.optionsSource
    if (!src || (Array.isArray(selector.options) && selector.options.length)) return selector
    const proxied = viaProxy(src)
    if (proxied && !opts.server) {
      try { console.warn('mateu: a proxied app-context optionsSource needs the server (_appsource)') } catch (e) { /* no console */ }
      return selector
    }
    try {
      const resolved = resolveRestSource(src) || {}
      let json
      if (proxied) {
        // the server's app-level `_appsource`: the browser names the ROLE and the picker's field,
        // never a url; the answer rides appData._restfetch like __restfetch__'s
        const inc = await opts.server({ _appSource: 'contextOptions', _field: selector.fieldName })
        const appData = (inc && inc.appData) || {}
        if (appData._restfetchError) throw new Error('proxied app-context options failed')
        json = appData._restfetch
      } else {
        json = await fetchRestJson(src, scope, opts.fetchImpl)
      }
      return { ...selector, options: mapItemsToOptions(json, resolved.itemsPath, resolved.valuePath, resolved.labelPath) }
    } catch (e) {
      try { console.warn('mateu: app-context options fetch failed', e) } catch (ignored) { /* no console */ }
      return selector
    }
  }))
}

// ── REST actions (and the route's `data:` load, `__restdata__`) ──────────────────────────────

/** The restAction a context declares for this action id, or null. */
export function restActionOf(ctx, actionId) {
  const action = declaredActionOf(ctx, actionId)
  return action && action.restAction && action.restAction.source ? action.restAction : null
}

const restRouteOf = (r) => String(r || '').replace(/^\/+/, '').replace(/\/+$/, '').split('?')[0]

/**
 * Runs a restAction (= mateu-component handleRestAction) and answers with the increment the
 * reducer applies: on success the object at `resultPath` merged into the surface's state, the
 * interpolated `successMessage` as a toast and `successRoute` as a navigation (back to the route
 * already on screen: a re-run of the listing's search instead, or nothing would refresh); on
 * failure an error toast and nothing else. `forEachSelectedRow` runs once per checked row
 * (crud_selected_items) — in the browser for a direct source, as ONE proxied call otherwise.
 */
export async function runRestAction(ctx, actionId, rest, componentState, opts = {}) {
  // the call's own parameters (a kanban move's _cardId/_toColumnId and the moved card's item) sit over
  // the state its templates read — the proxied leg merges them the same way (RestProxyCalls.callState)
  const callParameters = opts.parameters || {}
  const state = { ...(componentState || (ctx && ctx.state) || {}), ...callParameters }
  const data = (ctx && ctx.data) || {}
  const target = (ctx && ((ctx.tree && ctx.tree.id) || ctx.id)) || ''
  const kind = actionId === '__restdata__' ? 'data' : 'action'
  const isProxy = viaProxy(rest.source) && !!opts.server
  // what the service said (its error body: e.detail direct, _restfetchError.detail proxied) when it
  // said something, else the generic text
  // a validation answer naming the form's fields marks them (refusedFieldsOf reads `data.errors`, as
  // for a save the Mateu server refused); a field the form lacks is named in the message
  const failure = (status, detail, fieldErrors) => {
    const named = fieldErrors && typeof fieldErrors === 'object' ? Object.keys(fieldErrors) : []
    if (kind === 'action' && named.length) {
      const ids = (ctx && ctx.tree ? collectFields(ctx.tree).map((f) => f.fieldId) : []).concat(Object.keys(state))
      const errors = {}
      const unplaced = []
      for (const name of named) {
        const text = String(fieldErrors[name])
        const id = fieldErrorTargetOf(name, ids)
        if (id) errors[id] = [text]
        else unplaced.push(name + ': ' + text)
      }
      const text = ['There are validation errors'].concat(unplaced).join('\n')
      return restIncrement(Object.keys(errors).length ? [{ targetComponentId: target, data: { errors } }] : [],
        [{ variant: 'error', text }])
    }
    return restIncrement([], [{ variant: 'error',
      text: (typeof detail === 'string' && detail.trim()) ? detail : 'Request failed' + (status > 0 ? ' (HTTP ' + status + ')' : '') }])
  }
  const success = (json, mergeResult) => {
    const fragments = []
    let merged = state
    if (mergeResult && rest.resultPath != null) {
      const value = getByPath(json, rest.resultPath)
      if (value && typeof value === 'object') {
        merged = { ...state, ...value }
        fragments.push({ targetComponentId: target, state: value })
      }
    }
    const scope = { state: merged, data, appState: opts.appState || {} }
    const messages = []
    const commands = []
    const msg = interpolateRest(rest.successMessage, scope)
    if (msg) messages.push({ variant: 'success', text: msg })
    const route = interpolateRest(rest.successRoute, scope)
    if (route && route.indexOf('${') < 0) {
      if (opts.route != null && restRouteOf(route) === restRouteOf(opts.route)) {
        // back to the screen on display: refresh what it lists instead of navigating. The PAGE's
        // listing re-runs its `search`; a listing nested in the content (a record page's documents)
        // re-runs its own load — a `search` sent to a page with no listing of its own is refused (403).
        for (const refresh of refreshActionsOf(ctx)) {
          commands.push({ targetComponentId: target, type: 'RunAction', data: { actionId: refresh } })
        }
      } else {
        commands.push({ targetComponentId: target, type: 'NavigateTo', data: route })
      }
    }
    return restIncrement(fragments, messages, commands)
  }
  const fromProxy = (inc, mergeResult) => {
    // the same call is still in flight (a double click): it answers for itself — this one is no
    // success to report, nor a successRoute to follow while the first may yet be refused (R-5)
    if (!inc || isDuplicateAnswer(inc)) return duplicateAnswer()
    // the source asked for a step-up nobody confirmed: the call was not made. Nothing to report after
    // a "no"; when every attempt was refused it failed
    const unconfirmed = unconfirmedStepUpOf(inc)
    if (unconfirmed) return unconfirmed === 'cancelled' ? inc : failure(0)
    const appData = (inc && inc.appData) || {}
    const err = appData._restfetchError
    if (err) return failure(typeof err.status === 'number' ? err.status : 0, err.detail, err.fieldErrors)
    return success(appData._restfetch, mergeResult)
  }

  if (rest.forEachSelectedRow) {
    const rows = state.crud_selected_items || []
    if (!rows.length) return restIncrement([], [{ variant: 'warning', text: 'Select rows first' }])
    try {
      if (isProxy) return fromProxy(await opts.server({ _sourceKind: kind, _sourceId: actionId, _forEachSelectedRow: true }, false), false)
      await Promise.all(rows.map((row) => fetchRestJson(rest.source, { state: { ...state, ...row }, row, data, appState: opts.appState || {} }, opts.fetchImpl)))
      return success(null, false)
    } catch (e) {
      return failure(e && e.status, e && e.detail, e && e.fieldErrors)
    }
  }
  try {
    if (isProxy) return fromProxy(await opts.server({ ...callParameters, _sourceKind: kind, _sourceId: actionId }, kind === 'data'), true)
    const json = await fetchRestJson(rest.source, { state, data, appState: opts.appState || {} }, opts.fetchImpl)
    return success(json, true)
  } catch (e) {
    try { console.warn('mateu: rest action failed', e) } catch (ignored) { /* no console */ }
    return failure(e && e.status, e && e.detail, e && e.fieldErrors)
  }
}

// ── the transport hook ────────────────────────────────────────────────────────────────────────

/**
 * Whether an action of this context is answered from a REST source — and then the promise of its
 * increment; null when it is an ordinary Mateu action (it goes to the server as always).
 *
 * @param opts.server (parameters, idempotent) → Promise<increment>: the `__restfetch__` round trip
 * @param opts.route the route on screen (a successRoute back to it refreshes instead of navigating)
 */
export function restAnswerOf(ctx, actionId, componentState, opts = {}) {
  if (!ctx || !actionId) return null
  const rest = restActionOf(ctx, actionId)
  if (rest) return runRestAction(ctx, actionId, rest, componentState, opts)
  if (String(actionId).indexOf(NESTED_LISTING_ACTION) === 0) return nestedListingAnswerOf(ctx, actionId, opts)
  if (String(actionId).indexOf(KANBAN_ACTION) === 0) return kanbanAnswerOf(ctx, actionId, opts)
  if (actionId === 'search') {
    const node = restListingOf(ctx)
    if (node) return restRowsIncrement(ctx, node, componentState || ctx.state || {}, opts)
  }
  return null
}
