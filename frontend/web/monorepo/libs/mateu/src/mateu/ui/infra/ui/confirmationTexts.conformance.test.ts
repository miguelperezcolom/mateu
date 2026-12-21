import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { confirmationAskedOf, confirmationDialogTexts, type ConfirmationAsked } from './confirmationTexts.ts'
import type Action from '@mateu/shared/apiClients/dtos/componentmetadata/Action'

/**
 * The confirmation corpus (conformance/client/confirmation-texts.json): what the framework asks before
 * an action that declares no texts. Redwood, React Native and IntelliJ run the same file.
 */
type Dict = Record<string, unknown>
const corpus = JSON.parse(readFileSync(
    fileURLToPath(new URL('../../../../../../../../../../conformance/client/confirmation-texts.json', import.meta.url)), 'utf8',
)) as {
    asked: { name: string, action: Action, actionId: string, tree: Dict, state: Dict, parameters: Dict, expected: ConfirmationAsked }[]
    texts: { name: string, lang: string, action: Action, asked: ConfirmationAsked, expected: Dict }[]
}

describe('confirmation conformance — what the screen knows of the question', () => {
    it.each(corpus.asked.map(c => [c.name, c] as const))('%s', (_, c) => {
        expect(confirmationAskedOf(c.action, c.actionId, c.tree, c.state, c.parameters)).toEqual(c.expected)
    })
})

describe('confirmation conformance — the words', () => {
    it.each(corpus.texts.map(c => [c.name, c] as const))('%s', (_, c) => {
        expect(confirmationDialogTexts(c.action, c.asked, c.lang)).toEqual(c.expected)
    })
})
