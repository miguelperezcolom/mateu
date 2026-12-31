// @vitest-environment jsdom
import { afterEach, beforeAll, expect, it } from 'vitest'
import type { EditorProperties } from './editor-properties'

beforeAll(async () => {
    window.matchMedia ??= ((q: string) => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {} })) as any
    await import('./editor-properties')
})
afterEach(() => { document.body.innerHTML = '' })

it('a click on the text of a checkbox ticks it', async () => {
    const el = document.createElement('editor-properties') as EditorProperties
    el.node = { type: 'FormField', id: 'email', label: 'Email', dataType: 'string' }
    const changes: unknown[] = []
    el.addEventListener('prop-changed', (e) => changes.push((e as CustomEvent).detail))
    document.body.appendChild(el)
    await el.updateComplete
    const row = [...el.shadowRoot!.querySelectorAll<HTMLElement>('.check')].find((r) => r.textContent!.trim() === 'required')!
    row.click()
    expect(row.querySelector('input')!.checked).toBe(true)
    expect(changes).toEqual([{ key: 'required', value: true }])
})
