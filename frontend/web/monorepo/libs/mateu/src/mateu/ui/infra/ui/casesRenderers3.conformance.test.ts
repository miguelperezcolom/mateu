import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { fragmentIsCurrent } from './callbackTokenGuard.ts'
import { asRedirect } from './redirectOfLoad.ts'
import { unknownTagsAsText } from './tagsAsText.ts'
import { filledMarkdown } from './markdownFill.ts'

const corpus = (name: string): any => JSON.parse(readFileSync(
    fileURLToPath(new URL(`../../../../../../../../../../conformance/client/${name}.json`, import.meta.url)), 'utf8'))

describe('client conformance: streams, redirecting loads, tags as text, values in Markdown', () => {
    it('stream fragments', () => {
        const requests: Record<string, object> = {}
        const requestOf = (name?: string) => name ? (requests[name] ??= {}) : undefined
        for (const c of corpus('stream-fragments').cases) {
            const receiver = { callbackToken: c.receiver.callbackToken,
                answering: c.receiver.answering && { request: requestOf(c.receiver.answering.request)!, token: c.receiver.answering.token } }
            const initiator = c.message.initiator === 'self' ? receiver : c.message.initiator === 'other' ? {} : undefined
            expect(fragmentIsCurrent(receiver, { ...c.message, initiator, request: requestOf(c.message.request) }), c.name).toBe(c.expected)
        }
    })
    it('a load that redirects', () => {
        for (const c of corpus('redirect-of-load').cases) {
            const out = asRedirect([{ type: 'NavigateTo', data: 'x' }] as never, c.actionId, c.baseUrl, c.route, c.path)!
            expect(!!out[0].redirect, c.name).toBe(c.redirect)
        }
    })
    it('what only looks like a tag', () => {
        for (const c of corpus('tags-as-text').cases) expect(unknownTagsAsText(c.input), c.input).toBe(c.expected)
    })
    it('the values of the page in Markdown', () => {
        const { scopes, cases } = corpus('markdown-values')
        for (const c of cases) expect(filledMarkdown(c.text, scopes), c.text).toBe(c.expected)
    })
})
