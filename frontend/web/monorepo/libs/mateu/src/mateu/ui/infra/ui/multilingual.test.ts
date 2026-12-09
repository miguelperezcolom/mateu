import { describe, expect, it } from 'vitest'
import {
    initialLanguage, languageName, mergeTranslations, multilingualConfigOf, parseLanguages, preferredText,
    snapshotOf, textsOf, translateParameters, translationTargets, translationsOf, withText,
} from './multilingual'

const config = (attributes: Record<string, string>) =>
    multilingualConfigOf(Object.entries(attributes).map(([key, value]) => ({ key, value })))

describe('multilingual fields', () => {
    it('reads what the field offers from its attributes', () => {
        const c = config({ languages: 'es, en ,es,', multiline: 'true', translateActionId: 'translate-description' })
        expect(c).toEqual({ languages: ['es', 'en'], multiline: true, translatable: true, autoTranslate: false,
            translateActionId: 'translate-description' })
        expect(config({ translatable: 'false', autoTranslate: 'true' })).toMatchObject({
            languages: ['en'], translatable: false, autoTranslate: true, translateActionId: undefined })
        expect(multilingualConfigOf({ languages: 'de' }).languages).toEqual(['de'])
        expect(parseLanguages(undefined)).toEqual([])
    })

    it('holds only the string entries of an object', () => {
        expect(textsOf({ es: 'Mesa', en: null, de: 3 })).toEqual({ es: 'Mesa', de: '3' })
        expect(textsOf('Mesa')).toEqual({})
        expect(textsOf(['x'])).toEqual({})
    })

    it('shows the UI language first, else the main one', () => {
        expect(initialLanguage(['es', 'en'], 'en-GB')).toBe('en')
        expect(initialLanguage(['es', 'pt-BR'], 'pt')).toBe('pt-BR')
        expect(initialLanguage(['es', 'en'], 'fr')).toBe('es')
        expect(initialLanguage(['es', 'en'], undefined)).toBe('es')
    })

    it('a compact view shows one text', () => {
        expect(preferredText({ es: ' ', en: 'Table' }, 'es')).toBe('Table')
        expect(preferredText({ 'pt-BR': 'Mesa' }, 'pt')).toBe('Mesa')
        expect(preferredText({}, 'es')).toBe('')
    })

    it('an emptied language is left out of the value', () => {
        expect(withText({ es: 'Mesa' }, 'en', 'Table')).toEqual({ es: 'Mesa', en: 'Table' })
        expect(withText({ es: 'Mesa', en: 'Table' }, 'en', '')).toEqual({ es: 'Mesa' })
    })

    it('translates into the empty or machine-filled languages, all of them only when asked', () => {
        const c = config({ languages: 'es,en,de,fr' })
        const texts = { es: 'Mesa', en: 'Table', de: 'Tisch (auto)' }
        expect(translationTargets(c, 'es', texts, new Set(['de']), false)).toEqual(['de', 'fr'])
        const full = { es: 'Mesa', en: 'Table', de: 'Tisch', fr: 'Table' }
        expect(translationTargets(c, 'es', full, new Set(), false)).toEqual([])
        expect(translationTargets(c, 'es', full, new Set(), true)).toEqual(['en', 'de', 'fr'])
        expect(translateParameters('Mesa', 'es', ['en'])).toEqual({ _text: 'Mesa', _from: 'es', _targets: ['en'] })
    })

    it('reads the translations off the answer', () => {
        expect(translationsOf({ fragments: [{ data: { _translations: { en: 'Table' } } }] })).toEqual({ en: 'Table' })
        expect(translationsOf({ fragments: [] })).toEqual({})
        expect(translationsOf(undefined)).toEqual({})
    })

    it('never writes over what the user typed while the translation was on its way', () => {
        const asked = snapshotOf({ es: 'Mesa' }, ['en', 'de'])
        expect(asked).toEqual({ en: '', de: '' })
        // the user typed German meanwhile; French was never asked for
        const now = { es: 'Mesa', de: 'Tisch' }
        const merged = mergeTranslations(now, new Set(), { en: 'Table', de: 'Tisch!', fr: 'Table' }, asked)
        expect(merged.texts).toEqual({ es: 'Mesa', en: 'Table', de: 'Tisch' })
        expect([...merged.machine]).toEqual(['en'])
        expect(merged.changed).toBe(true)
        expect(mergeTranslations(now, new Set(), {}, asked).changed).toBe(false)
    })

    it('names a language in the UI language', () => {
        expect(languageName('es', 'en')).toBe('Spanish')
        expect(languageName('de', 'es')).toBe('Alemán')
        expect(languageName('zz-not-a-language-tag!!', 'en')).toBe('zz-not-a-language-tag!!')
    })
})
