/**
 * A text written in several languages (`@Multilingual`, stereotype `multilingual`; EXPERIMENTAL).
 *
 * The value is an object, language → text. What the field offers travels in its generic
 * attributes: `languages` (comma list, the main one first), `multiline`, `autoTranslate`,
 * `translatable=false`, and `translateActionId` — present only while the server has a translator
 * and the caller may edit the field. Pure rules here, shared by every web renderer (the element is
 * mateu-multilingual-field; React Native and Redwood keep ports of the same rules):
 *
 * - the language shown first is the UI's (exact tag, else its primary subtag), else the main one;
 * - a translation asked for is applied to a language only while that language still holds what it
 *   held when it was asked (the user may type there meanwhile: what they typed wins);
 * - the "auto" switch fills the languages that are empty or were filled by the machine, never one
 *   a person wrote.
 */

export interface MultilingualConfig {
    languages: string[]
    multiline: boolean
    translatable: boolean
    autoTranslate: boolean
    translateActionId?: string
}

export type Texts = Record<string, string>

const attribute = (attributes: unknown, key: string): string | undefined => {
    if (!attributes) return undefined
    if (Array.isArray(attributes)) {
        const pair = (attributes as { key?: string, value?: unknown }[]).find(a => a?.key == key)
        return pair?.value != null ? String(pair.value) : undefined
    }
    const value = (attributes as Record<string, unknown>)[key]
    return value != null ? String(value) : undefined
}

/** The languages of a comma list: trimmed, no blanks or repeats. */
export function parseLanguages(raw: string | undefined | null): string[] {
    const out: string[] = []
    for (const part of (raw ?? '').split(',')) {
        const language = part.trim()
        if (language && !out.includes(language)) out.push(language)
    }
    return out
}

/** What the field offers, read off its attributes (English when no language travels). */
export function multilingualConfigOf(attributes: unknown): MultilingualConfig {
    const languages = parseLanguages(attribute(attributes, 'languages'))
    const translateActionId = attribute(attributes, 'translateActionId')?.trim() || undefined
    return {
        languages: languages.length ? languages : ['en'],
        multiline: attribute(attributes, 'multiline') === 'true',
        translatable: attribute(attributes, 'translatable') !== 'false',
        autoTranslate: attribute(attributes, 'autoTranslate') === 'true',
        translateActionId,
    }
}

/** The texts of a value: an object's string entries (anything else holds none). */
export function textsOf(value: unknown): Texts {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return {}
    const out: Texts = {}
    for (const [language, text] of Object.entries(value as Record<string, unknown>)) {
        if (text != null) out[language] = String(text)
    }
    return out
}

export const isWritten = (text: string | undefined | null): boolean => !!text && /\S/.test(text)

const primary = (tag: string): string => tag.split(/[-_]/)[0].toLowerCase()

/** The language shown first: the UI's (exact, else its primary subtag), else the main one. */
export function initialLanguage(languages: string[], uiLocale?: string | null): string {
    const wanted = uiLocale?.trim()
    if (wanted) {
        if (languages.includes(wanted)) return wanted
        const match = languages.find(l => primary(l) === primary(wanted))
        if (match) return match
    }
    return languages[0] ?? 'en'
}

/** The one text a read-only or compact view shows: `language`'s, else the first written. */
export function preferredText(texts: Texts, language?: string | null): string {
    if (language && isWritten(texts[language])) return texts[language]
    if (language) {
        const match = Object.keys(texts).find(l => primary(l) === primary(language) && isWritten(texts[l]))
        if (match) return texts[match]
    }
    const first = Object.values(texts).find(isWritten)
    return first ?? ''
}

/** The texts with `language` set to `text`; an emptied language is left out. */
export function withText(texts: Texts, language: string, text: string): Texts {
    const out = { ...texts }
    if (text === '') delete out[language]
    else out[language] = text
    return out
}

/**
 * The languages a translation from `source` is asked for: the empty or machine-filled ones; when
 * the user asks explicitly and there are none, every other language.
 */
export function translationTargets(config: MultilingualConfig, source: string, texts: Texts,
                                   machine: ReadonlySet<string>, explicit: boolean): string[] {
    const others = config.languages.filter(l => l !== source)
    const open = others.filter(l => !isWritten(texts[l]) || machine.has(l))
    return open.length || !explicit ? open : others
}

/** The `action-requested` parameters of a translation. */
export function translateParameters(text: string, source: string, targets: string[]) {
    return { _text: text, _from: source, _targets: targets }
}

/** The translations an answer carries (`fragments[].data._translations`), else none. */
export function translationsOf(answer: unknown): Texts {
    const fragments = (answer as { fragments?: { data?: Record<string, unknown> }[] } | undefined)?.fragments
    for (const fragment of fragments ?? []) {
        const found = fragment?.data?.['_translations']
        if (found && typeof found === 'object') return textsOf(found)
    }
    return {}
}

/**
 * Lays translations over the texts: a language takes its translation only when it was asked for
 * and still holds what it held then (`asked`), so a language the user typed in meanwhile keeps it.
 * Answers the new texts and machine marks (the translated languages become machine-filled).
 */
export function mergeTranslations(texts: Texts, machine: ReadonlySet<string>, translations: Texts,
                                  asked: Texts): { texts: Texts, machine: Set<string>, changed: boolean } {
    const out = { ...texts }
    const marks = new Set(machine)
    let changed = false
    for (const [language, translated] of Object.entries(translations)) {
        if (!(language in asked)) continue
        if ((texts[language] ?? '') !== asked[language]) continue
        if (!isWritten(translated) || out[language] === translated) continue
        out[language] = translated
        marks.add(language)
        changed = true
    }
    return { texts: out, machine: marks, changed }
}

/** What each target held when the translation was asked for. */
export function snapshotOf(texts: Texts, targets: string[]): Texts {
    const out: Texts = {}
    for (const language of targets) out[language] = texts[language] ?? ''
    return out
}

/** The name of a language in the UI's language ("Español", "German"…), else its code. */
export function languageName(code: string, uiLocale?: string | null): string {
    try {
        const names = new Intl.DisplayNames([uiLocale || 'en'], { type: 'language' })
        const name = names.of(code)
        if (name && name !== code) return name.charAt(0).toLocaleUpperCase(uiLocale || 'en') + name.slice(1)
    } catch {
        // an unknown tag or no Intl.DisplayNames: the code
    }
    return code
}
