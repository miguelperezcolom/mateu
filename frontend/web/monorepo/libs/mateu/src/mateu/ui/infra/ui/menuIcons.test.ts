// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import { render } from 'lit'
import { menuIcon } from '@infra/ui/renderers/neutralIcon.ts'
import { MateuApp } from '@infra/ui/mateu-app.ts'

const draw = (t: unknown) => { const d = document.createElement('div'); render(t as never, d); return d }
const option = (label: string, icon?: string, submenus: unknown[] = []) => ({ label, icon, route: `/${label}`, submenus }) as never

/** The icon a menu entry declares is its own, in the left menu and in the hamburger's (which drew one icon for all). */
describe('menu icons', () => {
    it('draws the declared icon and nothing without one', () => {
        expect(draw(menuIcon('vaadin:bed')).querySelector('[data-icon="vaadin:bed"]')).not.toBeNull()
        expect(draw(menuIcon(undefined)).children).toHaveLength(0)
    })

    it('the left menu: groups and their entries', () => {
        const app = new MateuApp()
        const d = draw(app.renderOptionOnLeftMenu(option('Stays', 'vaadin:bed', [option('Bookings', 'vaadin:calendar'), option('Plain')])))
        expect([...d.querySelectorAll('[data-icon]')].map(e => e.getAttribute('data-icon'))).toEqual(['vaadin:bed', 'vaadin:calendar'])
    })

    it('the hamburger: each entry with its own', () => {
        const app = new MateuApp()
        const items = app.mapItems([option('Stays', 'vaadin:bed', [option('Bookings', 'vaadin:calendar')]), option('Guests', 'vaadin:users')] as never, '')
        const d = draw(app.renderSideNav(items, undefined))
        expect([...d.querySelectorAll('[data-icon]')].map(e => e.getAttribute('data-icon'))).toEqual(['vaadin:bed', 'vaadin:calendar', 'vaadin:users'])
    })
})
