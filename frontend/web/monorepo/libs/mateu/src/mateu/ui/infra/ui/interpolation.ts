// Same shapes as renderers/types.ts, declared here so this file stays platform-free (React Native
// loads it through src/shared/mateuLib.ts).
type ComponentState = Record<string, any>
type ComponentData = Record<string, any>
import { evaluate } from "./expression.ts";

/**
 * Extra named variables made available to an interpolated expression, besides
 * `state` and `data` (e.g. `{ appState, appData }`).
 */
export type InterpolationContext = Record<string, unknown>

// ---------------------------------------------------------------------------------------------
// Template parsing
//
// SECURITY: a text is NEVER turned into JS source as a whole. It used to be wrapped in backticks
// and handed to `new Function`, so a backtick or a `${` anywhere in the text — including in DATA
// that an earlier substitution had put there — became code running in every viewer's browser.
// Now the text is split into literal segments, copied as plain strings, and `${ expr }`
// expression segments; only the expression bodies (which come from the UI definition/metadata,
// never from data) are compiled and evaluated. A substituted value is never evaluated again.
//
// Literal segments: the only escapes recognised are `\${` → a literal `${` (no expression) and
// `\\` → `\`. Every other character — including a backtick, a lone `$`, a `}` and any other
// backslash sequence such as `\n` — is kept verbatim. (Under the old template-literal evaluation
// `\n`, `\t`, `\u…` were cooked into control characters and an unknown escape like `\d` lost its
// backslash; a text that relied on that now shows the backslash sequence as written. Put real
// newlines in the text instead.)
//
// Expression segments: the body runs from `${` to the matching `}`, honouring nested braces and
// string literals ('…', "…" and `…` with backslash escapes; a `…` literal may itself contain
// `${ … }`). Comments and regex literals are not recognised, so a `}` inside one of them ends
// the expression early — not a concern for the short expressions labels use.
// ---------------------------------------------------------------------------------------------

type Segment = { lit: string } | { expr: string }

/** `i` is at the opening quote; returns the index just after the closing quote. */
const skipQuoted = (s: string, i: number): number => {
    const q = s[i]
    for (let j = i + 1; j < s.length; j++) {
        const c = s[j]
        if (c === '\\') { j++; continue }
        if (c === q) return j + 1
    }
    throw new SyntaxError('Unterminated string literal in template expression')
}

/** `i` is at the opening backtick; returns the index just after the closing backtick. */
const skipBacktick = (s: string, i: number): number => {
    for (let j = i + 1; j < s.length; j++) {
        const c = s[j]
        if (c === '\\') { j++; continue }
        if (c === '`') return j + 1
        if (c === '$' && s[j + 1] === '{') {
            j = findExpressionEnd(s, j + 2) // index of the matching '}', the loop moves past it
        }
    }
    throw new SyntaxError('Unterminated template literal in template expression')
}

/** `i` is just after a `${`; returns the index of the matching `}`. */
const findExpressionEnd = (s: string, i: number): number => {
    let depth = 0
    let j = i
    while (j < s.length) {
        const c = s[j]
        if (c === "'" || c === '"') { j = skipQuoted(s, j); continue }
        if (c === '`') { j = skipBacktick(s, j); continue }
        if (c === '{') depth++
        else if (c === '}') {
            if (depth === 0) return j
            depth--
        }
        j++
    }
    throw new SyntaxError('Unterminated ${ expression in "' + s + '"')
}

const parseTemplate = (text: string): Segment[] => {
    const segments: Segment[] = []
    let lit = ''
    let i = 0
    while (i < text.length) {
        const c = text[i]
        if (c === '\\' && text[i + 1] === '\\') { lit += '\\'; i += 2; continue }
        if (c === '\\' && text[i + 1] === '$' && text[i + 2] === '{') { lit += '${'; i += 3; continue }
        if (c === '$' && text[i + 1] === '{') {
            const end = findExpressionEnd(text, i + 2)
            if (lit) segments.push({ lit })
            lit = ''
            segments.push({ expr: text.substring(i + 2, end) })
            i = end + 1
            continue
        }
        lit += c
        i++
    }
    if (lit) segments.push({ lit })
    return segments
}

// ---------------------------------------------------------------------------------------------
// Expression evaluation: only metadata-provided expression bodies are ever evaluated, and by
// Mateu's own sandboxed evaluator (expression.ts) — never `new Function`/`eval`, so the client
// runs under a Content Security Policy without 'unsafe-eval'.
// ---------------------------------------------------------------------------------------------

const evalExpr = (expr: string, ctx: InterpolationContext): unknown => evaluate(expr, ctx)

/** A money value: what a `dataType: money` field holds (`{value, currency, locale}`). */
export const isMoney = (v: unknown): v is { value: unknown, currency: unknown } =>
    !!v && typeof v === 'object' && !Array.isArray(v) && 'value' in v && 'currency' in v

/**
 * A substituted value as text: null/undefined → nothing, a MONEY value → its amount (its currency
 * is `${state.price.currency}`), anything else as a template literal converts it. A money value
 * used to land as "[object Object]" — and in a proxied write body as a Java map's toString. The
 * server's TemplateInterpolator, the .NET and Python ports and the Redwood core say the same.
 */
export const templateText = (v: unknown): string => {
    if (v === null || v === undefined) return ''
    if (isMoney(v)) return templateText(v.value)
    return String(v)
}

/**
 * Evaluates the `${…}` expressions of a text that is SHOWN and concatenates them with its
 * literal parts. A null/undefined value renders as nothing: an untagged template literal turned
 * them into the words "null"/"undefined", so a field left null painted "null" in a label, a
 * notice or a text — and a {@code @Notice} whose blank value should hide it showed a banner
 * saying "null". Any other value is converted like a template literal does (`String(value)`).
 * Throws on a failing expression — callers decide the error behaviour.
 */
const renderDisplayTemplate = (text: string, ctx: InterpolationContext, value: (v: string) => string = (v) => v): string => {
    let out = ''
    for (const seg of parseTemplate(text)) {
        if ('lit' in seg) {
            out += seg.lit
            continue
        }
        // `${i18n.key}` is resolved BEFORE the text gets here — by the server, or in bundle mode by
        // the bundle store from the manifest's catalogue. One that still arrives has no catalogue
        // behind it: show the key, never a blank or the raw expression.
        const i18nKey = I18N_KEY.exec(seg.expr)
        out += value(i18nKey ? i18nKey[1] : templateText(evalExpr(seg.expr, ctx)))
    }
    return out
}

/**
 * `s` as HTML TEXT: `& < > " '` escaped. A substituted value lands in a text that is rendered as
 * HTML (a page title, a div text): the text around it is the UI definition's markup, the value is
 * DATA and shows as written — `<b>` in a record name is the four characters, never bold, and a
 * value can no longer paint a form, a link or a beacon inside the page.
 */
export const escapeHtml = (s: string): string =>
    s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!)

/**
 * The text a renderer shows for a template it does not evaluate (a window title, a breadcrumb
 * built before any state exists): the literal escapes the server writes around data
 * (`Templates.literal`: `\${` → `${`, `\\` → `\`) are resolved, an expression is kept as written.
 * So the tab title, the breadcrumb and the page heading show the same string.
 */
export const literalText = (text: string | undefined): string | undefined => {
    // like the evaluating renderers: only a text carrying the marker is parsed as a template
    if (!text?.includes('${')) return text
    return text.replace(/\\(\\|\$\{)/g, (_m, esc: string) => esc === '\\' ? '\\' : '${')
}

/** A display expression that is just an i18n key reference (`i18n.orders.title`). */
const I18N_KEY = /^\s*i18n\.([A-Za-z0-9_][A-Za-z0-9_.-]*)\s*$/

const buildContext = (
    state?: ComponentState,
    data?: ComponentData,
    extra?: InterpolationContext
): InterpolationContext => ({ state: state ?? {}, data: data ?? {}, route: routeScopeOf(data), ...extra })

/**
 * The `route` scope: the path parameters of every level of the route a view answers
 * (`/customers/acme/orders/1234` → `{customerId: 'acme', orderId: '1234'}`), which the server sends
 * in the view's data under `_routeParams` (RouteParamsData). `${route.customerId}` reads it in any
 * text, source url, rowRoute or rule; `state` keeps carrying path parameters too.
 */
export const routeScopeOf = (data?: ComponentData): Record<string, unknown> => {
    const params = (data as Record<string, unknown> | undefined)?.['_routeParams']
    return params && typeof params === 'object' && !Array.isArray(params) ? params as Record<string, unknown> : {}
}

/**
 * Single source of truth for `${...}` label/title interpolation.
 *
 * Any string attribute that accepts a label or title (tab labels, section titles,
 * field labels, button labels, column headers, banner texts, KPI titles, …)
 * supports `${...}` template expressions evaluated against the current component
 * `state` and `data`. Pass `extra` to expose additional named variables to the
 * expression (e.g. `{ appState, appData }`).
 *
 * Texts without a `${` marker are returned unchanged (no evaluation cost).
 * A failing expression (syntax error, reference to an undeclared variable, …)
 * does NOT break rendering: the raw text is returned and a warning is logged.
 */
export function interpolate(text: string, state?: ComponentState, data?: ComponentData, extra?: InterpolationContext): string
export function interpolate(text: string | undefined, state?: ComponentState, data?: ComponentData, extra?: InterpolationContext): string | undefined
export function interpolate(
    text: string | undefined,
    state?: ComponentState,
    data?: ComponentData,
    extra?: InterpolationContext
): string | undefined {
    if (!text?.includes('${')) return text
    try {
        return renderDisplayTemplate(text, buildContext(state, data, extra))
    } catch (e) {
        console.warn(`Mateu: could not interpolate "${text}":`, e)
        return text
    }
}

/**
 * A copy of a component's metadata with the named text fields interpolated, for the renderers that
 * draw their texts straight from the metadata (a hero's title, a MetricCard's value, an avatar's
 * image URL…). Only string values carrying a `${` change; everything else is kept as it is, and the
 * metadata itself is never mutated (it is the wire component, re-rendered on every state change).
 */
export const interpolateFields = <T extends object>(
    metadata: T,
    keys: readonly (keyof T)[],
    state?: ComponentState,
    data?: ComponentData,
    extra?: InterpolationContext
): T => {
    let copy: T | undefined
    for (const key of keys) {
        const value = metadata[key]
        if (typeof value === 'string' && value.includes('${')) {
            copy ??= { ...metadata }
            ;(copy as Record<keyof T, unknown>)[key] = interpolate(value, state, data, extra)
        }
    }
    return copy ?? metadata
}

/**
 * Like {@link interpolate} but keeps the historical error behaviour of page
 * titles/subtitles/KPI texts: on a failing expression the error message is
 * returned (so the problem is visible in the rendered page). The result is
 * meant to be rendered as HTML — callers must sanitize it (see `safeHtml`): the text's own
 * markup is kept, every substituted VALUE is HTML-escaped ({@link escapeHtml}).
 */
export const possiblyHtml = (
    text: string | undefined,
    state: ComponentState,
    data: ComponentData
): string | undefined => {
    if (text && text.indexOf("${") >= 0) {
        try {
            return renderDisplayTemplate(text, buildContext(state, data), escapeHtml)
        } catch (e) {
            return escapeHtml((e as Error).message)
        }
    }
    return text;
}

/**
 * Interpolation used by text components, notices and dialog/drawer header titles.
 * Expressions see `state`, `data`, `appState` and `appData`. On a failing
 * expression a descriptive error message is returned as the content (so the
 * problem is visible in the rendered page) and the error is logged.
 *
 * SINGLE pass. It used to evaluate the result a second time when it still
 * contained a `${` marker, which executed any `${…}` found in substituted DATA
 * (stored XSS). A value that itself contains a template is now shown literally.
 * The name is kept so callers don't change.
 */
export const interpolateNested = (
    text: string | undefined,
    state: ComponentState,
    data: ComponentData,
    appState: ComponentState,
    appData: ComponentData
): string | undefined => {
    if (!text?.includes('${')) return text
    const ctx = buildContext(state, data, { appState: appState ?? {}, appData: appData ?? {} })
    let content = text
    try {
        content = renderDisplayTemplate(text, ctx)
    } catch (e) {
        content = 'when evaluating ' + text + ' :' + e + ', where data is ' + data
            + ' and state is ' + state + ' and app state is ' + appState + ' and app data is ' + appData
        console.error(e, content, state, data, appState, appData)
    }
    return content
}

// ---------------------------------------------------------------------------------------------
// interpolateAndEvaluate: substituting values into SOURCE CODE safely
// ---------------------------------------------------------------------------------------------

type LexState = 'code' | "'" | '"' | '`'

/** Lexical state (code, or inside which string literal) after scanning `src` from `state`. */
const advanceLexState = (src: string, state: LexState): LexState => {
    for (let i = 0; i < src.length; i++) {
        const c = src[i]
        if (state === 'code') {
            if (c === "'" || c === '"' || c === '`') state = c
        } else if (c === '\\') {
            i++
        } else if (c === state) {
            state = 'code'
        }
    }
    return state
}

/** Escapes `s` so it can sit inside any JS string literal ('…', "…" or `…`) as plain text. */
const escapeForStringLiteral = (s: string): string =>
    s.replace(/[\\'"`\n\r\u2028\u2029]|\$\{/g, (m) => {
        switch (m) {
            case '\n': return '\\n'
            case '\r': return '\\r'
            case '\u2028': return '\\u2028'
            case '\u2029': return '\\u2029'
            case '${': return '\\${'
            default: return '\\' + m
        }
    })

/** A JS literal for `v` in code position: it can only ever be a value, never code. */
const toCodeLiteral = (v: unknown): string => {
    if (v === null) return 'null'
    if (v === undefined) return 'undefined'
    if (typeof v === 'number' || typeof v === 'boolean') return String(v)
    if (typeof v === 'bigint') return v + 'n'
    return JSON.stringify(v) ?? 'undefined'
}

/**
 * Interpolates `text` and then evaluates the resulting source as a JS expression
 * (historical `eval(eval(...))` of e.g. the confirm dialog's `openedCondition` and
 * rule expressions). Expressions see `state`, `data`, `appState` and `appData`,
 * plus any additional named variables passed in `extra` (e.g. `{ component }` for
 * rule expressions). Throws on failure — callers decide the error behaviour. The
 * typed (non-string) result of the final expression is returned as-is.
 *
 * SECURITY: the `${…}` values are inserted into the source as LITERALS, never as
 * code (they used to be pasted in raw, so a data value became code):
 * - a placeholder inside a string literal of the expression ('${e}', "${e}",
 *   `…${e}…`) gets the value's text (`String(value)`, as a template literal
 *   would) escaped for that literal: backslash, quotes, backtick, newlines and
 *   `${` are escaped;
 * - elsewhere numbers, booleans, null and undefined are inserted as their
 *   literal, and anything else (strings, objects, arrays) as `JSON.stringify(value)`.
 * So `${state.n} > 3` and `component.type == "${state.type}"` behave as before,
 * but an unquoted string value is now a string, not code (a state value "false"
 * is the truthy string "false"; "5" + 1 concatenates).
 */
export const interpolateAndEvaluate = (
    text: string,
    state: ComponentState,
    data: ComponentData,
    appState?: ComponentState,
    appData?: ComponentData,
    extra?: InterpolationContext
): unknown => {
    const ctx = buildContext(state, data, { appState: appState ?? {}, appData: appData ?? {}, ...extra })
    let source = ''
    let lex: LexState = 'code'
    for (const seg of parseTemplate(text)) {
        if ('lit' in seg) {
            source += seg.lit
            lex = advanceLexState(seg.lit, lex)
        } else {
            const v = evalExpr(seg.expr, ctx)
            source += lex === 'code' ? toCodeLiteral(v) : escapeForStringLiteral(String(v))
        }
    }
    // not cached: the source carries data values
    return evaluate(source, ctx, { cache: false })
}

/**
 * Evaluates `expr` as a single JS expression (no template pass) with `state`,
 * `data` and any `extra` named variables in scope, preserving the expression's
 * typed result (e.g. a boolean for a trigger condition or a disabled/visible
 * rule filter). Throws on failure — callers decide the error behaviour.
 */
export const evaluateExpression = (
    expr: string,
    state?: ComponentState,
    data?: ComponentData,
    extra?: InterpolationContext
): unknown => {
    return evaluate(expr, buildContext(state, data, extra))
}

/**
 * Evaluates the `${…}` expressions of `text` with `state`, `data` and any
 * `extra` named variables in scope. Unlike {@link interpolate} it THROWS on a
 * failing expression instead of falling back to the raw text — for callers
 * that implement their own error behaviour (e.g. validation messages).
 */
export const evaluateTemplate = (
    text: string,
    state?: ComponentState,
    data?: ComponentData,
    extra?: InterpolationContext
): string => renderDisplayTemplate(text, buildContext(state, data, extra))

// ---------------------------------------------------------------------------------------------
// URL templates: values percent-encoded by POSITION
// ---------------------------------------------------------------------------------------------

/**
 * Percent-encodes everything but the RFC 3986 unreserved characters (`A-Z a-z 0-9 - . _ ~`),
 * UTF-8, upper-case hex — byte for byte what the server's `TemplateInterpolator.urlEncode`, .NET's
 * `Uri.EscapeDataString` and Python's `quote(v, safe="")` produce. `encodeURIComponent` leaves
 * `!'()*` raw, so those are escaped on top.
 */
export const urlEncode = (value: string): string =>
    encodeURIComponent(value).replace(/[!'()*]/g, (c) => '%' + c.charCodeAt(0).toString(16).toUpperCase())

const ENCODE_CALL = 'encodeURIComponent'

/**
 * The argument of an expression that is exactly ONE `encodeURIComponent(…)` call, else undefined
 * (`encodeURIComponent(a) + encodeURIComponent(b)` is not one). Twin of the server's
 * `TemplateInterpolator.encodeCallArgument`.
 */
export const encodeCallArgument = (expr: string): string | undefined => {
    const e = expr.trim()
    if (!e.startsWith(ENCODE_CALL)) return undefined
    const rest = e.substring(ENCODE_CALL.length).trim()
    if (!rest.startsWith('(') || !rest.endsWith(')')) return undefined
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
            // the call closes before the end: something follows it
            if (depth === 0 && i !== rest.length - 1) return undefined
        }
    }
    return depth === 0 ? rest.substring(1, rest.length - 1) : undefined
}

/**
 * Interpolates a URL template, encoding every substituted value by where it lands — the browser
 * twin of the server's `TemplateInterpolator.interpolateUrl`, so a DIRECT call and a PROXIED one
 * reach the same url (every defect in this area has been the two legs disagreeing):
 *
 * - in the ORIGIN (scheme + authority, or a template that starts with `${…}` — a configured base)
 *   the value is substituted raw, but a `${state…}` there is refused: the client state must not
 *   choose the host;
 * - in the PATH it is encoded as a segment (`/` → `%2F`), and a dot segment (`.`/`..`) is refused,
 *   because URL parsers resolve those even percent-encoded;
 * - after a literal `?` or `#` it is encoded as a query component.
 *
 * Without it an id of `1/../../admin?x=` turned `/people/${state.id}` into a request for `/admin`.
 * Throws when a value is refused — the fetch fails instead of going somewhere it should not.
 *
 * An expression that is exactly one `encodeURIComponent(x)` call — how a value had to be written
 * before Mateu encoded it, and how existing sources still write it — means `${x}`: encoded ONCE,
 * here. Encoding its result again sent `Painting%252CPhotograph` for `Painting,Photograph`.
 */
export function interpolateUrl(
    text: string | undefined,
    state?: ComponentState,
    data?: ComponentData,
    extra?: InterpolationContext
): string | undefined {
    if (!text?.includes('${')) return text
    const ctx = buildContext(state, data, extra)
    const segments = parseTemplate(text)
    const first = segments[0]
    // an absolute url whose scheme is written literally: the origin runs to the first / ? # after ://
    let originOpen = !!first && 'lit' in first && first.lit.includes('://')
    let literalSoFar = ''
    let out = ''
    segments.forEach((seg, index) => {
        if ('lit' in seg) {
            if (originOpen) {
                const from = literalSoFar === '' ? seg.lit.indexOf('://') + 3 : 0
                if (/[/?#]/.test(seg.lit.substring(from))) originOpen = false
            }
            literalSoFar += seg.lit
            out += seg.lit
            return
        }
        const explicitlyEncoded = encodeCallArgument(seg.expr)
        const valueExpr = explicitlyEncoded ?? seg.expr
        const value = templateText(evalExpr(valueExpr, ctx))
        if (originOpen || index === 0) {
            if (/^\s*state\b/.test(valueExpr)) {
                throw new Error('A client state value cannot choose the origin of a URL: ' + text)
            }
            out += explicitlyEncoded !== undefined ? urlEncode(value) : value
        } else if (/[?#]/.test(literalSoFar)) {
            out += urlEncode(value)
        } else if (authorityOpen(out) && /^\s*(state|route)\b/.test(valueExpr)) {
            // a configured base that names a host and no path (`${appState.api}${state.x}`,
            // `${appState.api}:${state.port}`): what follows it without a `/` is still the authority,
            // and path encoding keeps `.evil.example` whole — the client value would pick the host
            throw new Error('A client state value cannot choose the origin of a URL: ' + text)
        } else {
            if (value === '.' || value === '..') throw new Error('A dot segment is not a valid path value: ' + value)
            out += urlEncode(value)
        }
    })
    return out
}

/** Whether the url written so far is absolute and still inside its authority: no `/ ? #` after `://`. */
const authorityOpen = (resolved: string): boolean => {
    const scheme = resolved.indexOf('://')
    return scheme >= 0 && !/[/?#]/.test(resolved.substring(scheme + 3))
}

/** A `${…}` resolver for a REST call: interpolates a header/body, and — through `.url` — a url. */
export type TemplateResolver = ((tpl: string | undefined) => string | undefined) & {
    url?: (tpl: string | undefined) => string | undefined
    /** the state it resolves against (what an offline answer reads its query from) */
    state?: Record<string, unknown>
}

/**
 * The resolver to hand `fetchExternalJson` and friends: plain interpolation for headers and body,
 * position-aware encoding ({@link interpolateUrl}) for the url. Use it instead of a bare
 * `(t) => interpolate(t, state, data)`, which would put the values in the url unencoded.
 */
export function templateResolver(state?: ComponentState, data?: ComponentData, extra?: InterpolationContext): TemplateResolver {
    const resolve: TemplateResolver = (t) => interpolate(t, state, data, extra)
    resolve.url = (t) => interpolateUrl(t, state, data, extra)
    resolve.state = (state ?? {}) as Record<string, unknown>
    return resolve
}
