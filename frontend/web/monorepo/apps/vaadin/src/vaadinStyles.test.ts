import { describe, expect, it } from 'vitest'
// @ts-expect-error plain JS module, shared by the lumo and aura entries
import { registerSectionCardStyles } from './vaadinStyles.js'

/**
 * A @Section's card is drawn without its chrome. Custom properties are inherited: stripping it with
 * `--vaadin-card-padding: 0` also emptied the cards INSIDE the section, and a nested form's fields
 * touched its border.
 */
describe('section card styles', () => {
    let target = ''
    let text = ''
    registerSectionCardStyles(
        (tag: string, styles: string) => { target = tag; text = styles },
        (strings: TemplateStringsArray) => strings.join(''),
    )

    it('strips the padding, border, background and shadow of a section card', () => {
        expect(target).toBe('vaadin-card')
        expect(text).toContain(':host(.mateu-section)')
        for (const rule of ['padding: 0', 'border-width: 0', 'background: transparent', 'box-shadow: none']) expect(text).toContain(rule)
    })

    it('sets nothing a card nested in the section would inherit', () => {
        expect(text).not.toMatch(/--[\w-]+\s*:/)
    })
})
