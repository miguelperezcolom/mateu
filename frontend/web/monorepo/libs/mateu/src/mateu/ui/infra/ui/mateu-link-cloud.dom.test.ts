// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { render } from 'lit'
import './mateu-link-cloud'
import type { MateuLinkCloud } from './mateu-link-cloud'
import { linkCloudBlocksOf, linkCloudColumnsOf } from './mateu-link-cloud'
import { renderActionPanel } from './renderers/actionPanelRenderer'
import { ComponentMetadataType } from '@mateu/shared/apiClients/dtos/ComponentMetadataType'

/**
 * The inline action panel (link cloud): drawn in the page, one navigation block per category,
 * populated links first and bold with their count, empty ones dimmed, the "Hide empty" toggle and
 * the standard action dispatch.
 */
const PANEL = {
    type: ComponentMetadataType.ActionPanel,
    inline: true,
    columns: 4,
    maxPerCategory: 2,
    hideUnpopulatedToggle: true,
    categories: [
        { title: 'Activity', actions: [
            { label: 'Changes', actionId: 'changes' },
            { label: 'Notes', actionId: 'notes', count: 3 },
            { label: 'Tasks', actionId: 'tasks' },
        ] },
        { title: 'Billing', actions: [
            { label: 'Payments', actionId: 'payments', populated: true, parameters: { id: 7 } },
            { label: 'Refunds', actionId: 'refunds', disabled: true },
        ] },
        { title: 'Archive', actions: [{ label: 'Old orders', actionId: 'old' }] },
    ],
}

describe('linkCloudBlocksOf', () => {
    it('lists populated links first (a count implies it), cuts at maxPerCategory and hides the empty ones on demand', () => {
        const blocks = linkCloudBlocksOf(PANEL)
        expect(blocks.map((b) => b.title)).toEqual(['Activity', 'Billing', 'Archive'])
        expect(blocks[0].links.map((l) => [l.label, l.count, l.populated])).toEqual([['Notes', 3, true], ['Changes', null, false]])
        expect(blocks[0].hiddenCount).toBe(1)
        expect(linkCloudBlocksOf(PANEL, { showAll: new Set([0]) })[0].links).toHaveLength(3)
        const hidden = linkCloudBlocksOf(PANEL, { hideEmpty: true })
        expect(hidden.map((b) => b.title)).toEqual(['Activity', 'Billing'])
        expect(hidden[0].links.map((l) => l.label)).toEqual(['Notes'])
        expect(hidden[0].hiddenCount).toBe(0)
    })

    it('asks for the server columns, 3 when none', () => {
        expect(linkCloudColumnsOf(PANEL)).toBe(4)
        expect(linkCloudColumnsOf({ type: ComponentMetadataType.ActionPanel })).toBe(3)
    })
})

describe('mateu-link-cloud (DOM)', () => {
    let events: { actionId: string, parameters: Record<string, unknown> }[]
    const listener = (e: Event) => events.push((e as CustomEvent).detail)
    const mount = async (panel: unknown = PANEL) => {
        const el = document.createElement('mateu-link-cloud') as MateuLinkCloud
        el.panel = panel as never
        document.body.appendChild(el)
        await el.updateComplete
        return el
    }
    const $ = (el: MateuLinkCloud, sel: string) => el.shadowRoot!.querySelector(sel) as HTMLElement
    const $$ = (el: MateuLinkCloud, sel: string) => Array.from(el.shadowRoot!.querySelectorAll(sel)) as HTMLElement[]

    beforeEach(() => { events = []; document.addEventListener('action-requested', listener) })
    afterEach(() => { document.removeEventListener('action-requested', listener); document.body.innerHTML = '' })

    it('is a navigation landmark with a heading and a list per category, in the columns asked for', async () => {
        const el = await mount({ ...PANEL, label: 'Related records' })
        const nav = $(el, 'nav')
        expect(nav.getAttribute('aria-label')).toBe('Related records')
        expect(nav.getAttribute('style')).toContain('--mateu-link-cloud-columns: 4')
        expect($(el, 'h2').textContent).toBe('Related records')
        expect($$(el, 'section h3').map((h) => h.textContent)).toEqual(['Activity', 'Billing', 'Archive'])
        const section = $(el, 'section')
        expect(section.getAttribute('aria-labelledby')).toBe(section.querySelector('h3')!.id)
        expect(section.querySelectorAll('ul > li > a')).toHaveLength(2)
    })

    it('without a label it has no heading and a generic accessible name', async () => {
        const el = await mount({ ...PANEL, hideUnpopulatedToggle: false })
        expect($(el, 'nav').getAttribute('aria-label')).toBe('Related')
        expect($(el, 'h2')).toBeNull()
        expect($(el, '.toggle')).toBeNull()
    })

    it('populated links go first and bold with their count announced; empty ones are dimmed; disabled ones are not links', async () => {
        const el = await mount()
        const links = $$(el, 'a.link')
        expect(links[0].textContent!.replace(/\s+/g, ' ').trim()).toBe('Notes (3)')
        expect(links[0].classList.contains('populated')).toBe(true)
        expect(links[1].classList.contains('empty')).toBe(true)
        const refunds = links.find((a) => a.textContent!.includes('Refunds'))!
        expect(refunds.hasAttribute('href')).toBe(false)
        expect(refunds.getAttribute('aria-disabled')).toBe('true')
    })

    it('a link dispatches its action with its parameters, like the overlay panel', async () => {
        const el = await mount()
        const payments = $$(el, 'a.link').find((a) => a.textContent!.includes('Payments'))!
        const click = new MouseEvent('click', { bubbles: true, cancelable: true })
        payments.dispatchEvent(click)
        expect(click.defaultPrevented).toBe(true)
        expect(events).toEqual([{ actionId: 'payments', parameters: { id: 7 } }])
        $$(el, 'a.link').find((a) => a.textContent!.includes('Refunds'))!.click()
        expect(events).toHaveLength(1)
    })

    it('"Hide empty" is a pressed toggle that hides the empty links and the blocks they leave empty', async () => {
        const el = await mount()
        const toggle = $(el, 'button.toggle')
        expect(toggle.getAttribute('aria-pressed')).toBe('false')
        toggle.click()
        await el.updateComplete
        expect(toggle.getAttribute('aria-pressed')).toBe('true')
        expect($$(el, 'section h3').map((h) => h.textContent)).toEqual(['Activity', 'Billing'])
        expect($$(el, 'a.link.empty')).toHaveLength(0)
        toggle.click()
        await el.updateComplete
        expect($$(el, 'section')).toHaveLength(3)
    })

    it('"Show more" reveals the rest of a block', async () => {
        const el = await mount()
        const more = $(el, 'button.more')
        expect(more.textContent).toContain('(1)')
        more.click()
        await el.updateComplete
        expect($(el, 'section').querySelectorAll('a.link')).toHaveLength(3)
        expect($(el, 'button.more')).toBeNull()
    })

    it('the ActionPanel renderer draws an inline panel as the cloud and the others as the overlay trigger', () => {
        const host = document.createElement('div')
        render(renderActionPanel({ type: 'ClientSide', metadata: PANEL } as never), host)
        expect(host.querySelector('mateu-link-cloud')).not.toBeNull()
        expect(host.querySelector('mateu-action-panel')).toBeNull()
        render(renderActionPanel({ type: 'ClientSide', metadata: { type: 'ActionPanel', categories: [] } } as never), host)
        expect(host.querySelector('mateu-action-panel')).not.toBeNull()
    })
})
