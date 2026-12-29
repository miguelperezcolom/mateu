// What a Mateu request is, and how its body and its answer are read. Pure: no browser API.
import { passwordFieldsOf, redact, redactText, HIDDEN } from './redact.js'

const WIRE = /^(.*?)\/mateu\/v3\/(sync|sse|upload|documents|client-log)(?:\/(.*))?$/
const STEP_UP_VERIFY = '_step-up-verify'

/** {base, kind, path, query} of a Mateu request's url, or null when the url is not one. */
export function wireOf(url) {
  let parsed
  try { parsed = new URL(url) } catch { return null }
  if (!/^https?:$/.test(parsed.protocol)) return null
  const match = WIRE.exec(parsed.pathname)
  if (!match) return null
  const path = match[3] ?? ''
  return { base: parsed.origin + match[1], kind: match[2], path: path === '_no_route' ? '' : path, query: parsed.search.slice(1) }
}

export function parseJson(text) {
  if (typeof text !== 'string' || text.trim() === '') return undefined
  try { return JSON.parse(text) } catch { return undefined }
}

/** The answers of a stream (`/sse/`): one JSON per event. `rest`: what is not an answer (an error, a cut event). */
export function parseStream(text) {
  const events = []
  const rest = []
  for (const block of String(text ?? '').split(/\r?\n\r?\n/)) {
    const lines = block.split(/\r?\n/)
    const data = lines.filter((l) => l.startsWith('data:')).map((l) => l.slice(5).trimStart()).join('\n')
    const json = data ? parseJson(data) : undefined
    if (json !== undefined) events.push(json)
    else if (block.trim() && !lines.every((l) => l === '' || /^(:|event:|id:|retry:)/.test(l))) rest.push(block.trim())
  }
  return { events, rest: rest.join('\n\n') }
}

const own = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? v : {})

/**
 * One line of the Actions view from a HAR entry and the text of its answer, or null when it is not a Mateu
 * request. Headers are not read at all. Bodies that are not JSON (files) are described, never kept.
 * `secretFields` is a Set that grows with every password field an answer declares.
 */
export function readRequest(entry, text, secretFields = new Set()) {
  const wire = wireOf(entry?.request?.url)
  if (!wire || entry.request.method === 'OPTIONS') return null
  const isWire = wire.kind === 'sync' || wire.kind === 'sse'
  const status = entry.response?.status || 0
  const sentRaw = parseJson(entry.request.postData?.text)
  const stream = wire.kind === 'sse' && /event-stream/i.test(entry.response?.content?.mimeType ?? '') ? parseStream(text) : undefined
  const answeredRaw = stream ? stream.events : parseJson(text)
  passwordFieldsOf(sentRaw, secretFields)
  passwordFieldsOf(answeredRaw, secretFields)

  let sent = redact(sentRaw, secretFields)
  if (own(sent).actionId === STEP_UP_VERIFY && own(sent.parameters).response !== undefined) {
    sent = { ...sent, parameters: { ...sent.parameters, response: HIDDEN } } // what the user typed to prove who they are
  }
  const answered = redact(answeredRaw, secretFields)
  const rq = own(sent)
  const size = entry.response?.content?.size
  return {
    kind: wire.kind,
    base: wire.base,
    url: redactText(entry.request.url),
    method: entry.request.method,
    startedAt: Date.parse(entry.startedDateTime) || 0,
    duration: Number.isFinite(entry.time) && entry.time >= 0 ? entry.time : undefined,
    status,
    size: typeof text === 'string' && text ? new TextEncoder().encode(text).length : size > 0 ? size : 0,
    route: redactText(typeof rq.route === 'string' && rq.route ? rq.route : '/' + safeDecode(wire.path)),
    action: isWire ? (typeof rq.actionId === 'string' ? rq.actionId : '') : wire.kind,
    isLoad: isWire && !rq.actionId,
    sent,
    sentNote: sentRaw === undefined && entry.request.postData ? 'The body is not JSON (a file, for example). It is not shown.' : '',
    answered,
    answeredNote: noteOf(status, text, answeredRaw, stream),
    // what the model reads: the increments of this answer, in order
    increments: isWire && status >= 200 && status < 300 ? (stream ? answered : answered ? [answered] : []) : [],
  }
}

function noteOf(status, text, answered, stream) {
  if (!status) return 'There was no answer: the request was cancelled, blocked or the server could not be reached.'
  if (stream?.rest) return 'Part of the stream is not a Mateu answer: ' + redactText(stream.rest).slice(0, 2000)
  if (stream && !stream.events.length) return 'The browser did not keep the content of this stream.'
  if (answered !== undefined) return ''
  if (text === undefined || text === null || text === '') return 'The answer has no content, or the browser did not keep it.'
  return 'The answer is not JSON. It is not shown.'
}

function safeDecode(path) { try { return decodeURIComponent(path) } catch { return path } }

/** What "Copy as JSON" puts on the clipboard. */
export const toCopy = (r) => ({
  time: new Date(r.startedAt).toISOString(), method: r.method, url: r.url, route: r.route, action: r.action,
  status: r.status, durationMs: r.duration === undefined ? null : Math.round(r.duration), sizeBytes: r.size,
  sent: r.sent ?? null, answered: r.answered ?? null,
  ...(r.sentNote || r.answeredNote ? { note: [r.sentNote, r.answeredNote].filter(Boolean).join(' ') } : {}),
})

/** The text the filter looks into: every word must be in the route, action, status, or the JSON sent and answered. */
export function matchesFilter(r, filter) {
  const words = filter.toLowerCase().split(/\s+/).filter(Boolean)
  if (!words.length) return true
  r.haystack ??= [r.route, r.action, r.isLoad ? 'load' : '', r.kind, r.status, r.url, JSON.stringify(r.sent ?? ''), JSON.stringify(r.answered ?? '')].join(' ').toLowerCase()
  return words.every((w) => r.haystack.includes(w))
}
