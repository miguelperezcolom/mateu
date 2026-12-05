/**
 * What a failed REST call's error body says, for a person — so a refused write reads "Image larger
 * than 2 MB" instead of "Request failed (HTTP 400)".
 *
 * A JSON object's `message`, `detail` (RFC 7807), `error` (a string, or an object with a message) or
 * `title`, in that order; else the body itself when it is short plain text (never HTML, never a
 * list). Control characters out, whitespace folded, at most 300 characters; undefined when there is
 * nothing worth showing. It is shown as TEXT (a toast), never as markup.
 *
 * The same rule runs on the server for a proxied call (RestProxyCalls.serviceMessageOf, which puts
 * it on `_restfetchError.detail`) and in Redwood (poc/restSources.mjs serviceMessageOf).
 */
export const SERVICE_MESSAGE_MAX = 300

export function serviceMessageOf(body: unknown): string | undefined {
    if (body == null) return undefined
    if (typeof body === 'object') return fromObject(body as Record<string, unknown>)
    const text = String(body).trim()
    if (!text) return undefined
    if (text.startsWith('{')) {
        try {
            return fromObject(JSON.parse(text))
        } catch {
            return undefined
        }
    }
    if (text.startsWith('<') || text.startsWith('[') || text.length > SERVICE_MESSAGE_MAX) return undefined
    return clipped(text)
}

function fromObject(json: Record<string, unknown> | null): string | undefined {
    if (!json || typeof json !== 'object' || Array.isArray(json)) return undefined
    for (const key of ['message', 'detail', 'error', 'title']) {
        const value = json[key]
        if (typeof value === 'string' && value.trim()) return clipped(value)
        if (value && typeof value === 'object') {
            const nested = (value as Record<string, unknown>).message
            if (typeof nested === 'string' && nested.trim()) return clipped(nested)
        }
    }
    return undefined
}

function clipped(text: string): string | undefined {
    // eslint-disable-next-line no-control-regex
    const clean = text.replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, '').replace(/\s+/g, ' ').trim()
    if (!clean) return undefined
    return clean.length > SERVICE_MESSAGE_MAX ? clean.slice(0, SERVICE_MESSAGE_MAX - 1) + '…' : clean
}

const FIELD_CONTAINERS = ['errors', 'invalid-params', 'invalidParams', 'fieldErrors', 'violations', 'detail']
const FIELD_KEYS = ['field', 'name', 'property', 'propertyPath', 'param', 'pointer', 'path', 'loc']
const FIELD_MESSAGE_KEYS = ['message', 'reason', 'detail', 'msg', 'defaultMessage', 'title']
const LOC_ROOTS = new Set(['body', 'query', 'path', 'header', 'cookie'])
export const MAX_FIELD_ERRORS = 50

/**
 * The fields a failed call's error body names (field → its first message) — so an API's validation
 * answer marks the form's fields instead of becoming one toast. Reads `errors`, `invalid-params`,
 * `invalidParams`, `fieldErrors`, `violations` and a `detail` LIST (FastAPI), the first that yields
 * any: RFC 7807/9457 and its common dialects (ASP.NET, Spring, Zalando). Undefined when none.
 *
 * Pinned by conformance/client/service-errors.json, which the proxied leg (Java ServiceFieldErrors,
 * the .NET and Python ports) and every client run.
 */
export function fieldErrorsOf(body: unknown): Record<string, string> | undefined {
    let json: unknown = body
    if (typeof body === 'string') {
        const text = body.trim()
        if (!text.startsWith('{')) return undefined
        try {
            json = JSON.parse(text)
        } catch {
            return undefined
        }
    }
    if (!json || typeof json !== 'object' || Array.isArray(json)) return undefined
    for (const key of FIELD_CONTAINERS) {
        const value = (json as Record<string, unknown>)[key]
        if (value == null) continue
        if (key === 'detail' && !Array.isArray(value)) continue
        const out = readFieldErrors(value)
        if (Object.keys(out).length > 0) return out
    }
    return undefined
}

function readFieldErrors(value: unknown): Record<string, string> {
    const out: Record<string, string> = {}
    const put = (field: string | undefined, message: string | undefined) => {
        if (field && message && !(field in out)) out[field] = message
    }
    if (Array.isArray(value)) {
        for (const entry of value) {
            if (Object.keys(out).length >= MAX_FIELD_ERRORS) break
            if (!entry || typeof entry !== 'object' || Array.isArray(entry)) continue
            const e = entry as Record<string, unknown>
            let field: string | undefined
            for (const k of FIELD_KEYS) {
                field = fieldNameOf(e[k], k === 'loc')
                if (field) break
            }
            let message: string | undefined
            for (const k of FIELD_MESSAGE_KEYS) {
                if (typeof e[k] === 'string') message = clipped(e[k] as string)
                if (message) break
            }
            put(field, message)
        }
    } else if (value && typeof value === 'object') {
        for (const [key, v] of Object.entries(value as Record<string, unknown>)) {
            if (Object.keys(out).length >= MAX_FIELD_ERRORS) break
            let message: string | undefined
            if (typeof v === 'string') message = clipped(v)
            else if (Array.isArray(v)) {
                for (const m of v) {
                    if (typeof m === 'string') message = clipped(m)
                    if (message) break
                }
            }
            put(normalizedFieldName(key), message)
        }
    }
    return out
}

function fieldNameOf(node: unknown, loc: boolean): string | undefined {
    if (loc && Array.isArray(node)) {
        const parts = node.map(p => String(p))
        if (parts.length && LOC_ROOTS.has(parts[0])) parts.shift()
        return parts.length ? parts.join('.') : undefined
    }
    return typeof node === 'string' ? normalizedFieldName(node) : undefined
}

/** `#/a/b`, `/a/b` → `a.b`; `$.a` → `a`; blank → undefined. */
function normalizedFieldName(raw: string): string | undefined {
    let s = raw.trim()
    if (s.startsWith('#')) s = s.slice(1)
    if (s.startsWith('/')) s = s.slice(1).split('/').join('.')
    else if (s.startsWith('$.')) s = s.slice(2)
    else if (s === '$') s = ''
    return s.trim() ? s : undefined
}

/**
 * The form field a service's field name lands on: the same id, else ignoring case, else with its
 * dots as Mateu's flattened `a-b` — undefined when the form has none.
 */
export function fieldErrorTarget(name: string, fieldIds: string[]): string | undefined {
    if (fieldIds.includes(name)) return name
    const lower = name.toLowerCase()
    const dashed = lower.split('.').join('-')
    return fieldIds.find(id => id.toLowerCase() === lower)
        ?? fieldIds.find(id => id.toLowerCase() === dashed)
}

/** A direct REST call answered with an error status; `detail` is what the service said, if anything. */
export class ExternalRestError extends Error {
    // plain fields, no parameter properties: the phone's tests run this file with node's type stripping
    readonly status: number
    readonly detail: string | undefined
    /** The fields its error body names (field → message) — `fieldErrorsOf`. */
    readonly fieldErrors?: Record<string, string>

    constructor(status: number, detail: string | undefined, fieldErrors?: Record<string, string>) {
        super(`External REST fetch failed: ${status}`)
        this.name = 'ExternalRestError'
        this.status = status
        this.detail = detail
        this.fieldErrors = fieldErrors
    }
}
