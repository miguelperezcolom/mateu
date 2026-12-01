import { describe, expect, it } from 'vitest'
import { ANONYMOUS_OWNER, jwtClaims, ownerKey, ownerOf, webOwnerOf } from './webOwner.ts'

const b64url = (o: unknown) => btoa(String.fromCharCode(...new TextEncoder().encode(JSON.stringify(o)))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
const jwt = (claims: unknown) => `h.${b64url(claims)}.s`

describe('who the web\'s offline copy belongs to', () => {
    it('the id token, else the Bearer token: issuer + subject (+ tenant), as the phone names it', () => {
        expect(webOwnerOf({ idToken: jwt({ iss: 'https://idp/', sub: 'ana' }), signedIn: true })).toBe(ownerOf('https://idp', 'ana'))
        expect(webOwnerOf({ accessToken: jwt({ iss: 'https://idp', sub: 'ana', tid: 't1' }), signedIn: false })).toBe(JSON.stringify(['oidc', 'https://idp', 'ana', 't1']))
        expect(webOwnerOf({ accessToken: jwt({ sub: 'ana', tenant_id: 't2' }), issuer: 'https://cfg', signedIn: true })).toBe(ownerOf('https://cfg', 'ana', 't2'))
        expect(webOwnerOf({ idToken: jwt({ sub: 'x' }), accessToken: jwt({ iss: 'i', sub: 'y', tenant: 't3' }), signedIn: true })).toBe(ownerOf('i', 'y', 't3'))
    })

    it('nobody signed in: anonymous; a session the page cannot name (cookie, opaque token): nobody', () => {
        expect(webOwnerOf({ signedIn: false })).toBe(ANONYMOUS_OWNER)
        expect(webOwnerOf({ signedIn: true })).toBeNull()
        expect(webOwnerOf({ accessToken: 'opaque', signedIn: false })).toBeNull()
        expect(webOwnerOf({ accessToken: jwt({ iss: 'i' }), signedIn: false })).toBeNull()
    })

    it('claims of a JWT only; anything else is not one', () => {
        expect(jwtClaims('a.b')).toBeNull()
        expect(jwtClaims(`h.${b64url([1])}.s`)).toBeNull()
        expect(jwtClaims('h.%%%.s')).toBeNull()
        expect(jwtClaims(null)).toBeNull()
        expect(jwtClaims(jwt({ sub: 'ñ' }))).toEqual({ sub: 'ñ' })
        expect(ownerKey('x')).toMatch(/^[0-9a-f]{16}$/)
    })
})
