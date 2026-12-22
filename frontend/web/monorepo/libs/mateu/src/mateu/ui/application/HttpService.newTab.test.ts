// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'

/**
 * The new-tab intent of an action (newTab.ts) travels with its request: the answer is applied
 * inside it, so a NavigateTo the answer carries knows whether its click asked for a new tab —
 * whatever the user clicked while the request was out.
 */
const handled = vi.hoisted(() => ({ increment: undefined as unknown }))
vi.mock('@domain/commands/runAction/RunActionCommandHandler', () => ({
    runActionCommandHandler: { handle: vi.fn(async () => handled.increment) },
}))

import { httpService } from './HttpService'
import { upstream } from '@domain/state'
import { navigationWantsNewTab, noteClickForTest, resetNewTabIntent } from '@infra/ui/newTab'

afterEach(() => { resetNewTabIntent(); document.body.innerHTML = '' })

const run = async (newTab: boolean | undefined) => {
    handled.increment = { commands: [{ type: 'NavigateTo', data: '/orders/3' }], messages: [], fragments: [] }
    const seen: boolean[] = []
    const sub = upstream.subscribe((m) => { if (m.command?.type === 'NavigateTo') seen.push(navigationWantsNewTab()) })
    const initiator = document.body.appendChild(document.createElement('div'))
    try {
        await httpService.runAction({} as never, '', '', '', 'go', 'c1', {}, 'T', {}, {}, initiator, false,
            undefined, false, '', { newTab })
    } finally {
        sub.unsubscribe()
    }
    return seen
}

describe('HttpService.runAction', () => {
    it('applies the answer of a new-tab click with the intent in scope', async () => {
        noteClickForTest(false)
        expect(await run(true)).toEqual([true])
    })
    it('and the answer of a plain one without it, even after a later Ctrl-click', async () => {
        noteClickForTest(true)
        expect(await run(false)).toEqual([false])
    })
})
