// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest'
import './mateu-task-queue'
import './mateu-resource-grid'
import { onlyAnError } from '@infra/http/AxiosMateuApiClient.ts'

afterEach(() => { document.body.innerHTML = '' })

const ITEMS = [{ id: 'a', title: 'A', selected: true }, { id: 'b', title: 'B' }]

describe('the picked card', () => {
    for (const [tag, props] of [['mateu-task-queue', { groups: [{ items: ITEMS }] }], ['mateu-resource-grid', { items: ITEMS }]] as const) {
        it(`${tag}: goes back when the server fails, and stays when it answers`, async () => {
            const el = document.createElement(tag) as HTMLElement & Record<string, any>
            Object.assign(el, props, { actionId: 'pick' })
            // as the page's api caller does
            const caller = document.body.appendChild(document.createElement('div'))
            for (const type of ['backend-failed-event', 'backend-succeeded-event']) caller.addEventListener(type, e => e.stopPropagation())
            caller.appendChild(el)
            await el.updateComplete
            const ends = async (type: string, actionId: string, refused = false) => {
                el.dispatchEvent(new CustomEvent(type, { bubbles: true, composed: true, detail: { actionId, refused } }))
                await el.updateComplete
            }
            const buttons = () => [...el.shadowRoot!.querySelectorAll<HTMLElement>('[role=button]')]
            buttons()[1].click()
            expect(el.selectedId).toBe('b')
            await ends('backend-failed-event', 'other')
            expect(el.selectedId).toBe('b')
            await ends('backend-failed-event', 'pick')
            expect(el.selectedId).toBe('a')
            // an exception of the action is an answer too: an error and nothing else
            buttons()[1].click()
            await ends('backend-succeeded-event', 'pick', true)
            expect(el.selectedId).toBe('a')
            buttons()[1].click()
            await ends('backend-succeeded-event', 'pick')
            await ends('backend-failed-event', 'pick')
            expect(el.selectedId).toBe('b')
        })
    }
})

it('an answer with an error and nothing to draw is a refusal', () => {
    expect(onlyAnError({ messages: [{ variant: 'error' }], fragments: [] })).toBe(true)
    expect(onlyAnError({ data: { messages: [{ variant: 'error' }] } })).toBe(true)
    expect(onlyAnError({ messages: [{ variant: 'error' }], fragments: [{}] })).toBe(false)
    expect(onlyAnError({ messages: [{ variant: 'success' }] })).toBe(false)
    expect(onlyAnError(undefined)).toBe(false)
})
