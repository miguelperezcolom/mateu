// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import { LitElement, render } from 'lit'
import { renderTabLayout } from './renderLayouts'
import type { MateuStepNav } from './guidedStepNav'

const tabs = (id: string) => ({
    type: 'ClientSide', id, metadata: { type: 'TabLayout' },
    children: ['Extras', 'Details', 'Payment'].map((label, i) => ({
        type: 'ClientSide', id: 't' + i, metadata: { type: 'Tab', label, active: i === 0 }, children: [],
    })),
}) as never

const draw = async (id: string) => {
    const host = document.createElement('div')
    document.body.appendChild(host)
    render(renderTabLayout({} as LitElement, tabs(id), undefined, {}, {}, {}, {}), host)
    const nav = host.querySelector<MateuStepNav>('mateu-step-nav')
    const settle = async () => { await new Promise(r => setTimeout(r, 20)); await nav?.updateComplete }
    await settle()
    const buttons = () => [...(nav?.shadowRoot?.querySelectorAll('vaadin-button') ?? [])] as HTMLElement[]
    return { host, nav, buttons, settle, strip: host.querySelector('vaadin-tabs') as HTMLElement & { selected: number } }
}

describe('a guided process', () => {
    it('goes on and back with buttons under the step', async () => {
        const { buttons, settle, strip } = await draw('guided-process')
        expect(buttons().map(b => b.textContent)).toEqual(['Next'])
        buttons()[0].click(); await settle()
        expect(strip.selected).toBe(1)
        expect(buttons().map(b => b.textContent)).toEqual(['Previous', 'Next'])
        buttons()[1].click(); await settle()
        expect(buttons().map(b => b.textContent)).toEqual(['Previous'])
    })
    it('other tabs have none', async () => {
        expect((await draw('tabs')).nav).toBeNull()
    })
})
