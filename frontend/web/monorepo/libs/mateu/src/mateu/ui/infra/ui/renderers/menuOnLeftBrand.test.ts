import { describe, expect, it } from 'vitest'
import type App from '@mateu/shared/apiClients/dtos/componentmetadata/App.ts'
import { showsLeftMenuBrand } from './appRenderer'

/**
 * MENU_ON_LEFT has no header bar, so an app's @Logo/@Title used to show nowhere (a Baton console
 * report, 2026-12-13). The brand now heads the left menu whenever there is one.
 */
describe('MENU_ON_LEFT brand', () => {
    const app = (extra: Partial<App> = {}) => ({ menu: [], ...extra }) as unknown as App

    it('is drawn for a title, a logo or both', () => {
        expect(showsLeftMenuBrand(app({ title: 'Baton' }))).toBe(true)
        expect(showsLeftMenuBrand(app({ logo: '/images/baton.svg' }))).toBe(true)
        expect(showsLeftMenuBrand(app({ title: 'Baton', logo: '/images/baton.svg' }))).toBe(true)
    })

    it('is not drawn with neither', () => {
        expect(showsLeftMenuBrand(app())).toBe(false)
        expect(showsLeftMenuBrand(app({ title: '' }))).toBe(false)
    })
})
