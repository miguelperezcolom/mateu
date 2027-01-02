import { describe, expect, it } from 'vitest'
import { asRedirect } from './redirectOfLoad'

const go = [{ type: 'NavigateTo', data: '/issue/14', targetComponentId: 'x' }, { type: 'SetWindowTitle', data: 'I', targetComponentId: 'x' }]
const redirects = (...args: [string | undefined, string | undefined, string | undefined, string]) => asRedirect(go, ...args)!.map(c => !!c.redirect)

describe('a page that answers its load with "go there"', () => {
    it('is a redirect when it is the page in the address bar', () => {
        expect(redirects('', '/app', '/issues/14', '/app/issues/14')).toEqual([true, false])
        expect(redirects(undefined, 'http://host/app', 'issues/14?tab=2', '/app/issues/14/')).toEqual([true, false])
        expect(redirects('', '/app', '', '/app')).toEqual([true, false])
    })
    it('is a step like any other after an action, or from a view inside another page', () => {
        expect(redirects('save', '/app', '/issues/14', '/app/issues/14')).toEqual([false, false])
        expect(redirects('', '/app', '/summary/14', '/app/issues/14')).toEqual([false, false])
        expect(redirects('', '/app', '', '/app/issues/14')).toEqual([false, false])
    })
    it('leaves the rest alone', () => {
        expect(asRedirect(undefined, '', '', '', '/')).toBeUndefined()
        expect(asRedirect([go[1]], '', '/app', '', '/app')).toEqual([go[1]])
    })
})
