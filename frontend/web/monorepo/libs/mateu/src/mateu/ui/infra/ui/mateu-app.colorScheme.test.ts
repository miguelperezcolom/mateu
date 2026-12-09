// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { MateuApp } from './mateu-app'

/**
 * The app shell's part of the colour-scheme rule (colorScheme.ts, corpus color-scheme.json): it
 * puts the app's default where mateu-theme.js reads it (<meta name="mateu-color-scheme">), paints
 * stored choice > app default > device, and the toggle stores the opposite of what is APPLIED —
 * never the app default itself.
 */
const proto = MateuApp.prototype as any
const shell = () => {
    const self: any = { isDark: false }
    self.colorSchemeInputs = proto.colorSchemeInputs.bind(self)
    self.applyAppColorScheme = proto.applyAppColorScheme.bind(self)
    return self
}
const theme = () => document.documentElement.getAttribute('theme')
const meta = () => document.querySelector('meta[name="mateu-color-scheme"]')?.getAttribute('content')

describe('mateu-app colour scheme', () => {
    beforeEach(() => {
        localStorage.clear()
        document.head.innerHTML = ''
        document.documentElement.setAttribute('theme', 'light')
        ;(window as any).matchMedia = () => ({ matches: false, addEventListener() {} })
    })
    afterEach(() => { delete (window as any).matchMedia })

    it("paints the app's dark default and records it for the early script, storing nothing", () => {
        const app = shell()
        app.applyAppColorScheme({ type: 'App', defaultColorScheme: 'dark' })
        expect(theme()).toBe('dark')
        expect(app.isDark).toBe(true)
        expect(meta()).toBe('dark')
        expect(localStorage.getItem('mateu-theme')).toBeNull()
    })

    it("the user's stored choice wins over the app default", () => {
        localStorage.setItem('mateu-theme', 'light')
        shell().applyAppColorScheme({ type: 'App', defaultColorScheme: 'dark' })
        expect(theme()).toBe('light')
    })

    it("'system' (or none) leaves the device in charge and drops the meta", () => {
        document.head.innerHTML = '<meta name="mateu-color-scheme" content="dark">'
        shell().applyAppColorScheme({ type: 'App', defaultColorScheme: 'system' })
        expect(meta()).toBeUndefined()
        expect(theme()).toBe('light')
    })

    it('a nested MEDIATOR shell changes nothing', () => {
        document.head.innerHTML = '<meta name="mateu-color-scheme" content="dark">'
        shell().applyAppColorScheme({ type: 'App', variant: 'MEDIATOR' })
        expect(meta()).toBe('dark')
    })

    it('the toggle stores the opposite of what is applied', () => {
        const app = shell()
        app.applyAppColorScheme({ type: 'App', defaultColorScheme: 'dark' })
        // toggleTheme is an instance field (an arrow function): take it off a fresh element
        const toggle = Object.getOwnPropertyDescriptor(new (MateuApp as any)(), 'toggleTheme')!.value as () => void
        expect(typeof toggle).toBe('function')
        toggle()
        expect(localStorage.getItem('mateu-theme')).toBe('light')
        expect(theme()).toBe('light')
    })
})
