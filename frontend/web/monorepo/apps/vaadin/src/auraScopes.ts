/**
 * Where Vaadin's Aura stylesheet has to reach in a Mateu page, and in what form.
 *
 * Aura styles the Vaadin components FROM OUTSIDE (`vaadin-button { … }`, `::part(input-field)`),
 * from a document-level stylesheet. A selector only matches in its own tree, and Mateu draws every
 * Vaadin component inside its own elements' shadow roots (mateu-component, mateu-field…), so the
 * document sheet alone styles none of them. aura.js therefore gives each Mateu shadow root a copy —
 * the shadow form below — and keeps the full sheet at document level for the page itself.
 *
 * The shadow form drops what belongs to the PAGE: the root token blocks (`:root`, `:host` and their
 * `:where()` spellings). Left in, `:host` would re-declare every Aura token on every Mateu element
 * (an app's brand tokens set on the page would never reach a component) and paint the app background
 * gradient on each of them. Without them the tokens inherit from the page, as Aura intends.
 * @font-face and @scope (:root) also go: neither means anything inside a shadow root.
 *
 * The embedding firewall (firewallCss) is the Aura twin of lumo.js's scopedRootTokens: Aura's root
 * TOKENS (custom properties only — never its root background or colour) re-declared on
 * <mateu-ui>/<mateu-ux>, a closer ancestor than a host page's :root, so an embedded Mateu app keeps
 * its look whatever tokens the page around it declares.
 *
 * The CSSOM is read through the small structural types below (what a browser's CSSRule offers), so
 * the logic runs in unit tests without a browser.
 */

export interface StyleDeclarationLike {
    readonly length: number
    [index: number]: string
    getPropertyValue(name: string): string
    getPropertyPriority?(name: string): string
}

export interface RuleLike {
    readonly cssText: string
    selectorText?: string
    readonly style?: StyleDeclarationLike
    readonly cssRules?: RuleListLike
    readonly media?: { readonly mediaText: string }
    readonly conditionText?: string
    deleteRule?(index: number): void
}

export interface RuleListLike {
    readonly length: number
    [index: number]: RuleLike
}

/** The selectors of a selector list, split at its top-level commas (not inside `:is()`, `[…]` or quotes). */
export function splitSelectors(list: string): string[] {
    const out: string[] = []
    let depth = 0
    let quote: string | null = null
    let current = ''
    for (const ch of list) {
        if (quote) {
            if (ch === quote) quote = null
        } else if (ch === '"' || ch === "'") {
            quote = ch
        } else if (ch === '(' || ch === '[') {
            depth++
        } else if (ch === ')' || ch === ']') {
            depth--
        } else if (ch === ',' && depth === 0) {
            out.push(current.trim())
            current = ''
            continue
        }
        current += ch
    }
    if (current.trim()) out.push(current.trim())
    return out
}

const ROOT_SELECTOR = /^(?::where\(\s*)?:(?:root|host)(?:\s*\))?$/

/** `:root`, `:host`, `:where(:root)` or `:where(:host)`: the page's (or a host's) own token block. */
export const isRootSelector = (selector: string): boolean => ROOT_SELECTOR.test(selector.trim())

export const hasRootSelector = (list: string): boolean => splitSelectors(list).some(isRootSelector)

/** The selector list without its root selectors, or null when nothing else is left. */
export function withoutRootSelectors(list: string): string | null {
    const kept = splitSelectors(list).filter(s => !isRootSelector(s))
    return kept.length ? kept.join(', ') : null
}

const isStyleRule = (rule: RuleLike): boolean => typeof rule.selectorText === 'string' && !!rule.style
const isMediaRule = (rule: RuleLike): boolean => !!rule.media && !!rule.cssRules
const isSupportsRule = (rule: RuleLike): boolean =>
    rule.cssText.trimStart().startsWith('@supports') && !!rule.cssRules
/** A bare declaration block nested in a group rule inside a style rule (CSSNestedDeclarations). */
const isNestedDeclarations = (rule: RuleLike): boolean => !!rule.style && rule.selectorText === undefined
    && !rule.cssText.trimStart().startsWith('@')
const isPageOnly = (rule: RuleLike): boolean => /^@(font-face|scope|property)\b/.test(rule.cssText.trimStart())

/**
 * Turns a parsed copy of the Aura sheet into its shadow-root form, IN PLACE (constructed stylesheets
 * are mutable): root selectors removed from every selector list (a rule left with none is deleted,
 * nested rules with it) and the page-only at-rules deleted. Returns how many rules it deleted.
 */
export function adaptForShadowRoots(list: RuleListLike, owner: { deleteRule(index: number): void }): number {
    let deleted = 0
    for (let i = list.length - 1; i >= 0; i--) {
        const rule = list[i]
        if (isStyleRule(rule)) {
            const kept = withoutRootSelectors(rule.selectorText!)
            if (kept === null) {
                owner.deleteRule(i)
                deleted++
            } else if (kept !== rule.selectorText) {
                rule.selectorText = kept
            }
        } else if (isPageOnly(rule)) {
            owner.deleteRule(i)
            deleted++
        } else if (rule.cssRules && rule.deleteRule) {
            deleted += adaptForShadowRoots(rule.cssRules, rule as { deleteRule(index: number): void })
        }
    }
    return deleted
}

/** The custom-property declarations of a block, as `--a: x; --b: y` (ordinary properties left out). */
export function customProperties(style: StyleDeclarationLike): string {
    const out: string[] = []
    for (let i = 0; i < style.length; i++) {
        const name = style[i]
        if (!name.startsWith('--')) continue
        const priority = style.getPropertyPriority?.(name) ? ' !important' : ''
        out.push(`${name}: ${style.getPropertyValue(name).trim()}${priority}`)
    }
    return out.join('; ')
}

const preludeOf = (rule: RuleLike): string | null => {
    if (isMediaRule(rule)) return `@media ${rule.media!.mediaText}`
    if (isSupportsRule(rule)) {
        const text = rule.cssText.trimStart()
        return text.slice(0, text.indexOf('{')).trim()
    }
    return null
}

const wrapped = (preludes: string[], body: string): string =>
    preludes.reduceRight((inner, prelude) => `${prelude} { ${inner} }`, body)

/**
 * The firewall: every custom property Aura declares on the root, re-declared on `scope` with the
 * same @media / @supports conditions around it (a coarse pointer's bigger sizes included).
 */
export function firewallCss(list: RuleListLike, scope = 'mateu-ui, mateu-ux'): string {
    const out: string[] = []
    const emit = (preludes: string[], style: StyleDeclarationLike) => {
        const decls = customProperties(style)
        if (decls) out.push(wrapped(preludes, `${scope} { ${decls} }`))
    }
    const walk = (rules: RuleListLike, preludes: string[]) => {
        for (let i = 0; i < rules.length; i++) {
            const rule = rules[i]
            if (isStyleRule(rule)) {
                if (!hasRootSelector(rule.selectorText!)) continue
                emit(preludes, rule.style!)
                // declarations nested in a condition inside the root block (Aura's @supports refinements)
                const nested = rule.cssRules
                for (let j = 0; nested && j < nested.length; j++) {
                    const prelude = preludeOf(nested[j])
                    const inner = nested[j].cssRules
                    for (let k = 0; prelude && inner && k < inner.length; k++) {
                        if (isNestedDeclarations(inner[k])) emit([...preludes, prelude], inner[k].style!)
                    }
                }
            } else {
                const prelude = preludeOf(rule)
                if (prelude && rule.cssRules) walk(rule.cssRules, [...preludes, prelude])
            }
        }
    }
    walk(list, [])
    return out.join('\n')
}
