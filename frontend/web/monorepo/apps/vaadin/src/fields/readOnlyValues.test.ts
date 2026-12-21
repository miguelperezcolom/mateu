// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest'
import './mateu-field'
import type { MateuField } from './mateu-field'

/**
 * A read-only field shows its value as a person reads it: never "[object Object]", never the raw
 * codes of a multi-select / tree select, never the HTML source of rich text.
 */
const OPTIONS = [{ value: 'a', label: 'Alpha' }, { value: 'b', label: 'Bravo' }, { value: 'c', label: 'Charlie' }]
const TREE = [{ value: 'eu', label: 'Europe', children: [{ value: 'es', label: 'Spain' }, { value: 'fr', label: 'France' }] }]

const mount = async (f: Record<string, unknown>, value: unknown) => {
    const el = document.createElement('mateu-field') as MateuField
    el.field = { fieldId: 'f', dataType: 'string', stereotype: 'regular', label: 'Field', required: false,
        disabled: false, readOnly: true, ...f } as never
    el.state = { f: value }
    el.data = {}
    document.body.appendChild(el)
    await el.updateComplete
    await new Promise(r => setTimeout(r, 0))
    return el
}

/** Everything the field shows: its text (through nested shadow roots) and its inputs' values. */
const shown = (root: ParentNode): string => {
    let out = ''
    const walk = (node: ParentNode) => {
        for (const el of Array.from(node.querySelectorAll('*'))) {
            const v = (el as { value?: unknown }).value
            if (el.tagName.startsWith('VAADIN-') && typeof v === 'string') out += ' ' + v
            if (el.shadowRoot) { out += ' ' + (el.shadowRoot.textContent ?? ''); walk(el.shadowRoot) }
        }
    }
    out += ' ' + (root.textContent ?? '')
    walk(root)
    return out.replace(/\s+/g, ' ')
}

afterEach(() => { document.body.innerHTML = '' })

describe('read-only field values', () => {
    it('a file field shows the files’ names', async () => {
        const el = await mount({ dataType: 'file', stereotype: 'fileUpload' },
            [{ id: 'f1', name: 'contract.pdf' }, { id: 'f2', name: 'invoice.pdf' }])
        const text = shown(el.shadowRoot!)
        expect(text).not.toContain('[object Object]')
        expect(text).toContain('contract.pdf')
        expect(text).toContain('invoice.pdf')
    })

    it('a date range shows "from – to"', async () => {
        const el = await mount({ dataType: 'dateRange', stereotype: 'dateRange' }, { from: '2026-12-01', to: '2026-12-05' })
        const text = shown(el.shadowRoot!)
        expect(text).not.toContain('[object Object]')
        expect(text).toMatch(/2026.*–.*2026/)
    })

    it('a number range shows "from – to"', async () => {
        const el = await mount({ dataType: 'range', stereotype: 'numberRange' }, { from: 10, to: 60 })
        const text = shown(el.shadowRoot!)
        expect(text).not.toContain('[object Object]')
        expect(text).toContain('10 – 60')
    })

    it('a multi-select shows its options’ labels', async () => {
        const el = await mount({ dataType: 'array', stereotype: 'multiSelect', options: OPTIONS }, ['a', 'c'])
        expect(shown(el.shadowRoot!)).toContain('Alpha, Charlie')
    })

    it('a tree select shows the nested option’s label', async () => {
        const el = await mount({ stereotype: 'treeSelect', options: TREE }, 'es')
        expect(shown(el.shadowRoot!)).toContain('Spain')
    })

    it('rich text shows the formatted text, not its HTML source', async () => {
        const el = await mount({ stereotype: 'richText' }, '<p><b>Bold</b> and <i>italic</i> rich text</p>')
        const text = shown(el.shadowRoot!)
        expect(text).toContain('Bold and italic rich text')
        expect(text).not.toContain('<b>')
        expect(el.shadowRoot!.querySelector('b')?.textContent).toBe('Bold')
    })
})
