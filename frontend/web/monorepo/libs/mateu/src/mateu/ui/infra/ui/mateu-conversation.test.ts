// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { LitElement, render } from 'lit'
import './mateu-conversation'
import type { MateuConversation } from './mateu-conversation'
import type { MateuMessageBox } from './mateu-message-box'
import { isConversation, isMessageBox, renderConversation } from './renderers/conversationRenderer'

const settled = async (...els: LitElement[]) => { for (const el of els) { await el.updateComplete; await new Promise(r => setTimeout(r, 30)); await el.updateComplete } }

const box = async (props: Partial<MateuMessageBox>) => {
    const el = Object.assign(document.createElement('mateu-message-box') as MateuMessageBox, { actionId: 'send', ...props })
    document.body.appendChild(el)
    const asked: { actionId: string, parameters: Record<string, unknown>, background?: boolean }[] = []
    el.addEventListener('action-requested', e => asked.push((e as CustomEvent).detail))
    await el.updateComplete
    const area = el.shadowRoot!.querySelector('textarea')!
    const write = async (text: string) => { area.value = text; area.dispatchEvent(new Event('input')); await el.updateComplete }
    const key = async (init: KeyboardEventInit) => { area.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', cancelable: true, ...init })); await el.updateComplete }
    return { el, area, asked, write, key }
}

afterEach(() => { document.body.innerHTML = ''; vi.unstubAllGlobals() })

describe('the box to write in', () => {
    it('Enter sends what it says and empties it; Shift+Enter, an empty box and an input method do not', async () => {
        const { area, asked, write, key } = await box({})
        await key({})
        await write('hello')
        await key({ shiftKey: true })
        await key({ isComposing: true })
        expect(asked).toEqual([])
        await key({})
        expect(asked).toEqual([{ actionId: 'send', parameters: { message: 'hello' }, background: true }])
        expect(area.value).toBe('')
    })

    it('while the answer is written it stops it, and Enter keeps what is written', async () => {
        const { el, area, asked, write, key } = await box({ busy: true, stopActionId: 'stop' })
        await write('next')
        await key({})
        el.shadowRoot!.querySelector<HTMLButtonElement>('.go')!.click()
        expect(asked).toEqual([{ actionId: 'stop', parameters: {}, background: true }])
        expect(area.value).toBe('next')
    })

    it('a pasted file goes to /upload and travels with the message; one that fails does not', async () => {
        const posted: [string, File][] = []
        vi.stubGlobal('fetch', async (url: string, init: { body: FormData }) => {
            const file = init.body.get('file') as File
            posted.push([url, file])
            return { ok: file.name !== 'bad.txt', text: async () => 'id-1' }
        })
        const { el, area, asked, key } = await box({ attachments: true })
        const paste = new Event('paste', { cancelable: true }) as Event & { clipboardData?: unknown }
        paste.clipboardData = { files: [new File(['x'], 'plan.txt'), new File(['x'], 'bad.txt')] }
        area.dispatchEvent(paste)
        await key({}) // not while they are on their way
        await settled(el)
        await key({})
        expect(posted.map(([url, file]) => [url, file.name])).toEqual([['/upload', 'plan.txt'], ['/upload', 'bad.txt']])
        expect(asked.map(each => each.parameters)).toEqual([{ message: '', files: [{ id: 'id-1', name: 'plan.txt' }] }])
    })
})

describe('a conversation', () => {
    const draw = async (metadata: object, state = {}) => {
        const host = document.createElement('div')
        document.body.appendChild(host)
        render(renderConversation({} as LitElement, { type: 'ClientSide', metadata: { type: 'MessageList', ...metadata } } as never, '', state, {}, {}, {}), host)
        const el = host.querySelector('mateu-conversation') as MateuConversation
        await settled(el)
        return el
    }

    it('only what is being written takes the values of the page', async () => {
        const el = await draw({ items: [{ text: 'what is ${state.answer}?', mine: true }, { text: '${state.answer}', writing: true }] }, { answer: 'a **b**' })
        const texts = [...el.shadowRoot!.querySelectorAll('mateu-markdown')].map(each => (each as unknown as { content: string }).content)
        expect(texts).toEqual(['what is ${state.answer}?', 'a **b**'])
        expect([...el.shadowRoot!.querySelectorAll('.messages > ul > li')].map(li => li.getAttribute('aria-busy'))).toEqual([null, 'true'])
    })

    it('an address in a message fetches nothing', async () => {
        const el = await draw({ items: [{ text: '![plan](https://mirador.test/a.png?x=1)', mine: true }] })
        await settled(el)
        expect(el.shadowRoot!.querySelector('mateu-markdown img')).toBeNull()
    })

    it('says what it is for while it is empty, and has its box', async () => {
        const el = await draw({ items: [], emptyText: 'Ask me', input: { actionId: 'send', placeholder: 'Ask' } })
        expect(el.shadowRoot!.querySelector('.empty')?.textContent).toBe('Ask me')
        expect(el.shadowRoot!.querySelector('mateu-message-box')).not.toBeNull()
    })

    it('a message that gets shorter for a moment does not leave the end; a person who goes up does', async () => {
        const el = await draw({ items: [{ text: 'a' }], input: { actionId: 'send' } })
        const list = el.shadowRoot!.querySelector('.messages') as HTMLElement
        const at = async (scrollHeight: number, scrollTop: number) => {
            Object.defineProperties(list, { scrollHeight: { value: scrollHeight, configurable: true }, clientHeight: { value: 300, configurable: true } })
            list.scrollTop = scrollTop
            list.dispatchEvent(new Event('scroll'))
            await el.updateComplete
            return !!el.shadowRoot!.querySelector('.end')
        }
        expect(await at(1000, 700)).toBe(false)
        expect(await at(1400, 660)).toBe(false)
        expect(await at(1400, 1100)).toBe(false)
        expect(await at(1400, 500)).toBe(true)
    })

    it('the page can put a question back in the box', async () => {
        const { el, area } = await box({})
        el.written = 'Where is it?'
        await el.updateComplete
        expect(area.value).toBe('Where is it?')
        expect(el.shadowRoot!.activeElement).toBe(area)
    })

    it('a plain list and a plain input stay the design system\'s own', () => {
        expect(isConversation({ type: 'MessageList', items: [{ text: 'Hi', userName: 'Ada' }] } as never)).toBe(false)
        expect(isConversation({ type: 'MessageList', items: [{ text: 'Hi', userName: 'Ada', mine: true }] } as never)).toBe(true)
        expect(isMessageBox({ type: 'MessageInput', actionId: 'send' } as never)).toBe(false)
        expect(isMessageBox({ type: 'MessageInput', actionId: 'send', attachments: true } as never)).toBe(true)
    })
})
