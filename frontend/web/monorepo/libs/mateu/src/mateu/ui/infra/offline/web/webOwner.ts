/**
 * Who the web's offline copy belongs to (offline-sync.md §5.1, §8): the phone's owner rule
 * (React Native core/outboxOwner.ts) over what the page holds —
 *
 *  - the built-in sign-in's id token, else the Bearer token, when it is a JWT naming `sub`: its
 *    issuer + subject (+ tenant: `tid` / `tenant_id` / `tenant`) — a refreshed token of the same
 *    person is the same owner;
 *  - no token and no sign-in session at all: `anonymous` (a UI with no sign-in);
 *  - anything else — a cookie session the framework keeps (a redirect sign-in), an opaque token —
 *    names nobody the page can tell apart: null, and the UI works online only (a copy that cannot
 *    be matched to a person could be shown or sent as somebody else).
 *
 * The claims are read WITHOUT verifying them: they only partition what this browser keeps, they
 * authorise nothing — the server checks every request it is sent.
 */
import { digest } from '../digest.ts'

export const ANONYMOUS_OWNER = 'anonymous'

const base64UrlText = (text: string): string => {
    const b64 = text.replace(/-/g, '+').replace(/_/g, '/')
    const binary = atob(b64 + '==='.slice((b64.length + 3) % 4))
    return new TextDecoder().decode(Uint8Array.from(binary, (c) => c.charCodeAt(0)))
}

/** The claims of a JWT (its payload), or null when the token is not one. Not verified. */
export const jwtClaims = (token: string | null | undefined): Record<string, unknown> | null => {
    const parts = (token ?? '').split('.')
    if (parts.length !== 3) return null
    try {
        const parsed = JSON.parse(base64UrlText(parts[1])) as unknown
        return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed as Record<string, unknown> : null
    } catch {
        return null
    }
}

/** The canonical owner of an identity (identical to the phone's `ownerOf`). */
export const ownerOf = (issuer: string, subject: string, tenant = ''): string =>
    JSON.stringify(['oidc', issuer.trim().replace(/\/+$/, ''), subject, tenant])

const tenantOf = (claims: Record<string, unknown>): string => {
    for (const name of ['tid', 'tenant_id', 'tenant']) {
        const v = claims[name]
        if (typeof v === 'string' && v) return v
    }
    return ''
}

export interface WebIdentity {
    /** the built-in sign-in's id token, if any */
    idToken?: string | null
    /** the Bearer token the requests carry, if any */
    accessToken?: string | null
    /** the sign-in's configured issuer, when a token carries no `iss` */
    issuer?: string | null
    /** a sign-in session exists (even one whose token the page cannot read: a cookie session) */
    signedIn: boolean
}

/** The owner of what this page does now, or null when nobody it can name. */
export const webOwnerOf = (identity: WebIdentity): string | null => {
    for (const token of [identity.idToken, identity.accessToken]) {
        const claims = jwtClaims(token)
        const sub = claims?.['sub']
        if (!claims || typeof sub !== 'string' || !sub) continue
        const iss = typeof claims['iss'] === 'string' && claims['iss'] ? claims['iss'] as string : identity.issuer ?? ''
        if (!iss) continue
        return ownerOf(iss, sub, tenantOf(claims))
    }
    return !identity.signedIn && !identity.accessToken && !identity.idToken ? ANONYMOUS_OWNER : null
}

/** A short name of an owner for keys (never the owner itself). */
export const ownerKey = (owner: string): string => digest(owner)
