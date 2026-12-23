import { describe, expect, it } from 'vitest'
import type App from '@mateu/shared/apiClients/dtos/componentmetadata/App.ts'
import { paletteShortcutText, showsLeftMenuBrand, showsPaletteButton } from './appRenderer'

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

describe('MENU_ON_LEFT header search (the ⌘K palette)', () => {
    const app = (extra: Partial<App> = {}) => ({ menu: [], ...extra }) as unknown as App

    it('is drawn when there is something to search and the command center does not own ⌘K', () => {
        expect(showsPaletteButton(app({ menu: [{ label: 'Runs' }] as never }))).toBe(true)
        expect(showsPaletteButton(app({ globalSearchEnabled: true } as never))).toBe(true)
        expect(showsPaletteButton(app())).toBe(false)
        expect(showsPaletteButton(app({ menu: [{ label: 'Runs' }] as never, commandCenterEnabled: true } as never))).toBe(false)
    })

    it('reads the shortcut as the platform writes it', () => {
        expect(paletteShortcutText('MacIntel')).toBe('⌘K')
        expect(paletteShortcutText('macOS')).toBe('⌘K')
        expect(paletteShortcutText('iPhone')).toBe('⌘K')
        expect(paletteShortcutText('Win32')).toBe('Ctrl K')
        expect(paletteShortcutText('Linux x86_64')).toBe('Ctrl K')
        expect(paletteShortcutText(undefined)).toBe('Ctrl K')
    })
})
