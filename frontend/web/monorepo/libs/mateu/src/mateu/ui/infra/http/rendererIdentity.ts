/**
 * Who is calling: the `X-Mateu-Renderer` request header every Mateu sync/sse call carries,
 * `<name>/<version> wire/<major>.<minor>` (e.g. `vaadin/0.0.15 wire/3.0`). The server only logs a
 * mismatching wire major — it never refuses — so a renderer older than the server is visible in
 * its logs instead of only as a half-broken screen.
 *
 * Only Mateu endpoints get it: a third-party REST source (restAction / rowsSource / options) is
 * none of its business.
 */
import { SUPPORTED_WIRE_VERSION } from '@infra/http/wireVersion.ts'

export const RENDERER_HEADER = 'X-Mateu-Renderer'

let name = 'vaadin'
let version = 'unknown'

/** Header-safe token: printable ASCII without spaces or slashes, else `unknown`. */
const token = (value: string | undefined): string => {
    const cleaned = (value ?? '').trim().replace(/[^A-Za-z0-9._+-]/g, '')
    return cleaned === '' ? 'unknown' : cleaned.slice(0, 64)
}

/** Set by the renderer's composition root (its package version, injected at build time). */
export function setRendererIdentity(identity: { name?: string, version?: string }): void {
    if (identity.name !== undefined) name = token(identity.name)
    if (identity.version !== undefined) version = token(identity.version)
}

/** The header value, e.g. `vaadin/0.0.15 wire/3.0 flows/1 loads/1`, saying what a renderer version
 *  does not tell the server: `flows/1`, it runs flows that wait (the `Flow` command, flowSteps.ts);
 *  `loads/1`, it loads parts and columns after the page (`load`, mateu-component's DeferredParts and
 *  the listings' DeferredColumns). A renderer without `loads/1` never gets a `load`: the server serves those parts
 *  a notice in their place instead (CONTRACT A14). Only renderers built on this web core send it: React Native and
 *  the React renderers build their own header (RN core buildSkew.ts). */
export function rendererHeaderValue(): string {
    return `${name}/${version} wire/${SUPPORTED_WIRE_VERSION} flows/1 loads/1`
}

/** The header as a map, to spread into a request's headers. */
export function rendererHeaders(): Record<string, string> {
    return { [RENDERER_HEADER]: rendererHeaderValue() }
}
