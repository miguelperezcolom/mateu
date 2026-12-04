// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest'
import './mateu-multilingual-field'
import { MateuMultilingualField } from './mateu-multilingual-field'

afterEach(() => { document.body.innerHTML = ''; document.documentElement.lang = '' })

const attrs = (map: Record<string, string>) => Object.entries(map).map(([key, value]) => ({ key, value }))

async function mount(props: Partial<MateuMultilingualField> = {}) {
    const el = document.createElement('mateu-multilingual-field') as MateuMultilingualField
    Object.assign(el, { fieldId: 'description', label: 'Description', ...props })
    const changes: any[] = []
    const requests: any[] = []
    el.addEventListener('value-changed', e => changes.push((e as CustomEvent).detail))
    el.addEventListener('action-requested', e => requests.push((e as CustomEvent).detail))
    document.body.appendChild(el)
    await el.updateComplete
    return { el, changes, requests, root: el.shadowRoot! }
}

const tabs = (root: ShadowRoot) => [...root.querySelectorAll('[role=tab]')] as HTMLButtonElement[]
const inputs = (root: ShadowRoot) => [...root.querySelectorAll('.input')] as HTMLInputElement[]
const button = (root: ShadowRoot, text: string) =>
    [...root.querySelectorAll('button')].find(b => b.textContent!.trim() === text) as HTMLButtonElement

describe('mateu-multilingual-field', () => {
    it('opens on the UI language and switches language', async () => {
        document.documentElement.lang = 'en-GB'
        const { el, root } = await mount({ value: { es: 'Mesa', en: 'Table' }, fieldAttributes: attrs({ languages: 'es,en,de' }) })
        expect(tabs(root).map(t => t.textContent)).toEqual(['ES', 'EN', 'DE'])
        expect(el.currentLanguage).toBe('en')
        expect(inputs(root)[0].value).toBe('Table')
        expect(inputs(root)[0].getAttribute('aria-label')).toBe('Description (English)')
        tabs(root)[2].click()
        await el.updateComplete
        expect(el.currentLanguage).toBe('de')
        expect(inputs(root)[0].value).toBe('')
        expect(tabs(root)[2].dataset.written).toBe('false')
    })

    it('typing writes that language into the value; emptying one leaves it out', async () => {
        const { el, changes, root } = await mount({ value: { es: 'Mesa' }, fieldAttributes: attrs({ languages: 'es,en' }) })
        const input = inputs(root)[0]
        input.value = 'Mesa grande'
        input.dispatchEvent(new Event('input'))
        expect(changes.at(-1)).toEqual({ value: { es: 'Mesa grande' }, fieldId: 'description' })
        tabs(root)[1].click()
        await el.updateComplete
        const en = inputs(root)[0]
        en.value = ''
        en.dispatchEvent(new Event('input'))
        expect(changes.at(-1).value).toEqual({ es: 'Mesa grande' })
    })

    it('shows every language at once', async () => {
        const { el, root } = await mount({ value: { es: 'Mesa' }, fieldAttributes: attrs({ languages: 'es,en', multiline: 'true' }) })
        button(root, 'Show all languages').click()
        await el.updateComplete
        expect(inputs(root).map(i => i.tagName)).toEqual(['TEXTAREA', 'TEXTAREA'])
        expect(tabs(root)).toHaveLength(0)
    })

    it('offers translation only when the server does', async () => {
        const off = await mount({ value: { es: 'Mesa' }, fieldAttributes: attrs({ languages: 'es,en' }) })
        expect(button(off.root, 'Translate')).toBeUndefined()
        document.body.innerHTML = ''
        const locked = await mount({ value: { es: 'Mesa' }, readOnly: true,
            fieldAttributes: attrs({ languages: 'es,en', translateActionId: 'translate-description' }) })
        expect(button(locked.root, 'Translate')).toBeUndefined()
        expect(locked.root.querySelector('.text')!.textContent).toBe('Mesa')
    })

    it('translates into the open languages and keeps what the user typed meanwhile', async () => {
        const { el, changes, requests, root } = await mount({ value: { es: 'Mesa' },
            fieldAttributes: attrs({ languages: 'es,en,de', translateActionId: 'translate-description' }) })
        button(root, 'Translate').click()
        expect(requests).toHaveLength(1)
        expect(requests[0].actionId).toBe('translate-description')
        expect(requests[0].parameters).toEqual({ _text: 'Mesa', _from: 'es', _targets: ['en', 'de'] })
        expect(requests[0].callbackonly).toBe(true)
        // the user writes German before the answer lands
        el.value = { es: 'Mesa', de: 'Tisch' }
        requests[0].callback({ fragments: [{ data: { _translations: { en: 'Table', de: 'Tisch?' } } }] })
        expect(changes.at(-1).value).toEqual({ es: 'Mesa', de: 'Tisch', en: 'Table' })
        await el.updateComplete
        expect(tabs(root)[1].textContent).toBe('EN*')
    })

    it('an empty answer says the translation failed', async () => {
        const { el, requests, root } = await mount({ value: { es: 'Mesa' },
            fieldAttributes: attrs({ languages: 'es,en', translateActionId: 'translate-description' }) })
        button(root, 'Translate').click()
        requests[0].callback({ fragments: [] })
        await el.updateComplete
        expect(root.querySelector('[role=alert]')!.textContent).toBe('Could not translate')
    })

    it('the auto switch fills the open languages when a language is committed', async () => {
        const { el, requests, root } = await mount({ value: { es: 'Mesa' },
            fieldAttributes: attrs({ languages: 'es,en', translateActionId: 'translate-description', autoTranslate: 'true' }) })
        inputs(root)[0].dispatchEvent(new Event('change'))
        expect(requests).toHaveLength(1)
        requests[0].callback({ fragments: [{ data: { _translations: { en: 'Table' } } }] })
        await el.updateComplete
        // a machine-filled language committed again does not set off another round
        tabs(root)[1].click()
        await el.updateComplete
        inputs(root)[0].dispatchEvent(new Event('change'))
        expect(requests).toHaveLength(1)
    })
})
