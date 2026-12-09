// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest'
import { render } from 'lit'
import type ClientSideComponent from '@mateu/shared/apiClients/dtos/ClientSideComponent'
import { renderButton } from './renderButton'

/**
 * CalendarPage's toolbar (‹ Today › Month Week …) comes from the server in English, through the
 * app's Translator. When the Translator leaves those words as they are, the Vaadin button draws
 * them in the UI's language (`<html lang>`) from the chrome catalogue; a translated label stays.
 */
const button = (label: string, actionId: string, parameters: Record<string, unknown> = {}) =>
    ({ type: 'ClientSide', id: actionId, metadata: { type: 'Button', label, actionId, parameters }, children: [] }) as unknown as ClientSideComponent

const draw = (component: ClientSideComponent) => {
    const host = document.createElement('div')
    render(renderButton(component, {}, {}), host)
    return host.querySelector('vaadin-button')!.textContent!.trim()
}

afterEach(() => { document.documentElement.lang = '' })

describe("the Vaadin button and CalendarPage's built-in labels", () => {
    it('are drawn in Spanish in a Spanish UI', () => {
        document.documentElement.lang = 'es'
        expect(draw(button('Today', 'goCalendarToday'))).toBe('Hoy')
        expect(draw(button('Week', 'switchCalendarView', { _view: 'week' }))).toBe('Semana')
        expect(draw(button('List', 'switchCalendarView', { _view: 'list' }))).toBe('Lista')
        expect(draw(button('+ Create', 'createCalendarEvent'))).toBe('+ Crear')
    })

    it("keep the app's own translation and any other button's label", () => {
        document.documentElement.lang = 'es'
        expect(draw(button('Avui', 'goCalendarToday'))).toBe('Avui')
        expect(draw(button('Today', 'somethingElse'))).toBe('Today')
        document.documentElement.lang = 'en'
        expect(draw(button('Today', 'goCalendarToday'))).toBe('Today')
    })
})

describe('a ButtonGroup in content (a Button with children)', () => {
    const group = {
        type: 'ClientSide', id: 'more', children: [],
        metadata: { type: 'Button', label: 'More', children: [
            { type: 'Button', label: 'Export', actionId: 'export' },
            { type: 'Button', label: 'Archive', actionId: 'archive', parameters: { all: true } },
        ] },
    } as unknown as ClientSideComponent

    it('is a menu bar whose one item opens the group buttons, each running its own action', () => {
        const host = document.createElement('div')
        render(renderButton(group, {}, {}), host)
        const bar = host.querySelector('vaadin-menu-bar') as HTMLElement & { items: any[] }
        expect(bar).not.toBeNull()
        expect(bar.items[0].text).toBe('More')
        expect(bar.items[0].children.map((c: any) => c.text)).toEqual(['Export', 'Archive'])
        const seen: unknown[] = []
        host.addEventListener('action-requested', e => seen.push((e as CustomEvent).detail))
        bar.dispatchEvent(new CustomEvent('item-selected', { detail: { value: bar.items[0].children[1] } }))
        expect(seen).toEqual([{ actionId: 'archive', parameters: { all: true } }])
    })
})

describe('a split button (a ButtonGroup with a primary)', () => {
    const split = {
        type: 'ClientSide', id: 'save', children: [],
        metadata: { type: 'Button', label: 'Save', actionId: 'save', buttonStyle: 'primary', split: true, children: [
            { type: 'Button', label: 'Save as draft', actionId: 'saveDraft' },
        ] },
    } as unknown as ClientSideComponent

    it('is ONE menu bar: the primary runs its action, the named ▾ opens the rest', () => {
        const host = document.createElement('div')
        render(renderButton(split, {}, {}), host)
        const bar = host.querySelector('vaadin-menu-bar') as HTMLElement & { items: any[] }
        expect(bar.getAttribute('theme')).toBe('primary')
        expect(bar.items).toHaveLength(2)
        expect(bar.items[0].text).toBe('Save')
        expect(bar.items[0].children).toBeUndefined()
        expect(bar.items[1].tooltip).toBe('More actions')
        expect(bar.items[1].theme).toEqual(['primary', 'icon'])
        expect((bar.items[1].component as HTMLElement).textContent).toContain('More actions')
        expect(bar.items[1].children.map((c: any) => c.text)).toEqual(['Save as draft'])
        expect(bar.querySelector('vaadin-tooltip[slot="tooltip"]')).not.toBeNull()
        const seen: unknown[] = []
        host.addEventListener('action-requested', e => seen.push((e as CustomEvent).detail))
        bar.dispatchEvent(new CustomEvent('item-selected', { detail: { value: bar.items[0] } }))
        bar.dispatchEvent(new CustomEvent('item-selected', { detail: { value: bar.items[1].children[0] } }))
        expect(seen.map((d: any) => d.actionId)).toEqual(['save', 'saveDraft'])
    })
})

describe('hierarchical actions on a content button (the action tree)', () => {
    const tree = {
        type: 'ClientSide', id: 'docs', children: [],
        metadata: { type: 'Button', label: 'Documents', children: [
            { type: 'Button', label: 'Open', actionId: 'open' },
            { type: 'Button', label: 'Csv', actionId: 'csv', section: 'Export' },
            { type: 'Button', label: 'Pdf', actionId: 'pdf', section: 'Export', enabledWhen: "state.status == 'OPEN'", disabledReason: 'Only open orders' },
            { type: 'Button', label: 'Secret', actionId: 'secret', visibleWhen: 'appState.admin' },
            { type: 'Button', label: 'Print', separatorBefore: true, children: [
                { type: 'Button', label: 'Label', actionId: 'label' },
                { type: 'Button', label: 'Labels', children: [{ type: 'Button', label: 'A4', actionId: 'a4' }] },
            ] },
        ] },
    } as unknown as ClientSideComponent

    const bar = (state: Record<string, unknown>, appState: Record<string, unknown> = {}) => {
        const host = document.createElement('div')
        document.body.append(host)
        render(renderButton(tree, state, {}, appState, {}), host)
        return host.querySelector('vaadin-menu-bar') as HTMLElement & { items: any[] }
    }
    const shape = (items: any[]): unknown[] => items.map(i => i.component === 'hr' ? '—'
        : i.className === 'mateu-menu-heading' ? '#' + i.component.textContent
        : i.children ? { [i.text]: shape(i.children) } : (i.text ?? i.component.textContent) + (i.disabled ? ' (off)' : ''))

    it('draws sections, separators, submenus to three levels and drops hidden items', () => {
        expect(shape(bar({ status: 'CLOSED' }).items[0].children)).toEqual([
            'Open', '—', '#Export', 'Csv', 'Pdf (off)', '—', { Print: ['Label', { Labels: ['A4'] }] },
        ])
        expect(shape(bar({ status: 'OPEN' }, { admin: true }).items[0].children)).toContain('Secret')
    })

    it('a disabled item carries its reason as tooltip and description and does not run', () => {
        const b = bar({ status: 'CLOSED' })
        const pdf = b.items[0].children[4]
        expect(pdf.tooltip).toBe('Only open orders')
        expect(pdf.component.getAttribute('aria-description')).toBe('Only open orders')
        const seen: unknown[] = []
        b.addEventListener('action-requested', e => seen.push((e as CustomEvent).detail))
        b.dispatchEvent(new CustomEvent('item-selected', { detail: { value: pdf } }))
        expect(seen).toEqual([])
        b.dispatchEvent(new CustomEvent('item-selected', { detail: { value: b.items[0].children[6].children[1].children[0] } }))
        expect(seen).toEqual([{ actionId: 'a4', parameters: undefined }])
    })

    it('a lone button: visibleWhen hides it, enabledWhen disables it with its reason, confirm asks first', () => {
        const lone = (metadata: Record<string, unknown>, state: Record<string, unknown> = {}) => {
            const host = document.createElement('div')
            document.body.append(host)
            render(renderButton({ type: 'ClientSide', id: 'x', children: [], metadata: { type: 'Button', label: 'Go', actionId: 'go', ...metadata } } as unknown as ClientSideComponent, state, {}), host)
            return host
        }
        expect(lone({ visibleWhen: 'state.on' }).querySelector('vaadin-button')).toBeNull()
        const off = lone({ enabledWhen: 'selectionCount > 0', disabledReason: 'Select one row' }).querySelector('vaadin-button')!
        expect(off.hasAttribute('disabled')).toBe(true)
        expect(off.getAttribute('aria-description')).toBe('Select one row')
        expect(off.querySelector('vaadin-tooltip')!.getAttribute('text')).toBe('Select one row')
        const host = lone({ confirm: 'Go now?' })
        const seen: any[] = []
        host.addEventListener('action-requested', e => seen.push((e as CustomEvent).detail))
        ;(host.querySelector('vaadin-button') as HTMLElement).click()
        expect(seen).toEqual([])
        ;(document.querySelector('[role="alertdialog"] .mateu-confirm-accept') as HTMLElement).click()
        expect(seen[0]).toMatchObject({ actionId: 'go', _confirmed: true })
    })
})
