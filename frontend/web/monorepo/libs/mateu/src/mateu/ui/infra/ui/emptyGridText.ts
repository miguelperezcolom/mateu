import { chromeLanguage, chromeText, chromeTextf } from './chromeTexts'

/**
 * What an editable grid field with no rows says, in the page's language: "No lines added yet." The
 * field's label goes in the middle of the sentence, so in lower case — except in German, whose nouns
 * keep their capital, and in French, where it is quoted as it is.
 */
export const emptyGridText = (label?: string | null): string => {
    const name = label?.trim()
    if (!name) return chromeText('noItemsAddedYet')
    const lang = chromeLanguage()
    return chromeTextf('noRowsAddedYet', { name: lang === 'de' || lang === 'fr' ? name : name.toLocaleLowerCase(lang) })
}
