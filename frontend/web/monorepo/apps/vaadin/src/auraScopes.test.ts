import { describe, expect, it } from 'vitest'
import {
    adaptForShadowRoots,
    customProperties,
    firewallCss,
    hasRootSelector,
    isRootSelector,
    splitSelectors,
    withoutRootSelectors,
    type RuleLike,
    type RuleListLike,
    type StyleDeclarationLike,
} from './auraScopes'

// A tiny CSSOM double: what auraScopes reads off a browser's CSSRule, no more.
const style = (decls: Record<string, string>, important: string[] = []): StyleDeclarationLike => {
    const names = Object.keys(decls)
    const s: StyleDeclarationLike = {
        length: names.length,
        getPropertyValue: (n: string) => decls[n] ?? '',
        getPropertyPriority: (n: string) => (important.includes(n) ? 'important' : ''),
    }
    names.forEach((n, i) => { (s as unknown as Record<number, string>)[i] = n })
    return s
}

type MutableRule = RuleLike & { cssRules?: RuleListLike & RuleLike[] }

const list = (...rules: MutableRule[]): RuleListLike & MutableRule[] => rules as RuleListLike & MutableRule[]

const group = (rules: MutableRule[], extra: Partial<MutableRule>): MutableRule => {
    const children = list(...rules)
    return { ...extra, cssRules: children, deleteRule: (i: number) => { children.splice(i, 1) } } as MutableRule
}

const styleRule = (selectorText: string, decls: Record<string, string> = {}, nested: MutableRule[] = []): MutableRule => {
    const children = list(...nested)
    return {
        selectorText,
        style: style(decls),
        cssRules: children,
        deleteRule: (i: number) => { children.splice(i, 1) },
        get cssText() { return `${this.selectorText} { … }` },
    } as MutableRule
}

const sheet = (...rules: MutableRule[]) => {
    const rulesList = list(...rules)
    return { rules: rulesList, owner: { deleteRule: (i: number) => { rulesList.splice(i, 1) } } }
}

describe('splitSelectors', () => {
    it('splits at top-level commas only', () => {
        expect(splitSelectors(':where(:root), :where(:host), :is(a, b) > c, [x="1,2"]'))
            .toEqual([':where(:root)', ':where(:host)', ':is(a, b) > c', '[x="1,2"]'])
    })
})

describe('root selectors', () => {
    it('recognises the four spellings of the root token block', () => {
        for (const s of [':root', ':host', ':where(:root)', ' :where( :host ) ']) expect(isRootSelector(s)).toBe(true)
        for (const s of [':host([theme])', 'html', ':root[theme~=dark]', ':where([theme])']) expect(isRootSelector(s)).toBe(false)
        expect(hasRootSelector('vaadin-button, :host')).toBe(true)
        expect(hasRootSelector('vaadin-button, [theme]')).toBe(false)
    })

    it('drops them from a list, or says nothing is left', () => {
        expect(withoutRootSelectors(':root, :host, vaadin-button, ::part(input-field)')).toBe('vaadin-button, ::part(input-field)')
        expect(withoutRootSelectors(':where(:root), :where(:host)')).toBeNull()
        expect(withoutRootSelectors(':where(:root), :where(:host), :where([theme])')).toBe(':where([theme])')
    })
})

describe('adaptForShadowRoots', () => {
    it('deletes the root blocks and page-only rules, keeps the component rules', () => {
        const fontFace = { cssText: '@font-face { font-family: x }', style: style({}) } as MutableRule
        const scope = { cssText: '@scope (:root) { :where(:scope) { --a: 1 } }', cssRules: list() } as MutableRule
        const media = group([styleRule(':where(:root)', { '--aura-base-size': '18' }), styleRule('vaadin-button', { color: 'red' })],
            { cssText: '@media (pointer: coarse) { … }', media: { mediaText: '(pointer: coarse)' } })
        const surfaces = styleRule(':root, :host, vaadin-card', { '--x': '1' })
        const { rules, owner } = sheet(
            styleRule(':where(:root), :where(:host)', { '--aura-accent-color-light': 'blue', background: 'red' }),
            fontFace, scope, surfaces, media, styleRule('vaadin-button', { color: 'red' }))

        const deleted = adaptForShadowRoots(rules, owner)

        expect(deleted).toBe(4)
        expect(rules.map(r => r.selectorText ?? r.cssText)).toEqual(['vaadin-card', '@media (pointer: coarse) { … }', 'vaadin-button'])
        expect(media.cssRules!.length).toBe(1)
        expect(media.cssRules![0].selectorText).toBe('vaadin-button')
    })
})

describe('firewallCss', () => {
    it('re-declares only the custom properties of the root blocks on the scope', () => {
        const nestedSupports = group([{ cssText: '--aura-accent-surface: oklch(1 0 0);', style: style({ '--aura-accent-surface': 'oklch(1 0 0)' }) } as MutableRule],
            { cssText: '@supports (color: hsl(0 0 0)) { … }' })
        const { rules } = sheet(
            styleRule(':where(:root), :where(:host)', { '--aura-contrast-level': '1', color: 'var(--vaadin-text-color)', background: 'var(--aura-app-background)' }),
            styleRule(':root, :host, vaadin-button', { '--aura-neutral': 'x' }, [nestedSupports]),
            styleRule('vaadin-button', { '--vaadin-button-shadow': 'none' }),
            group([styleRule(':where(:root)', { '--aura-base-size': '18' })], { cssText: '@media (pointer: coarse) { … }', media: { mediaText: '(pointer: coarse)' } }),
        )

        expect(firewallCss(rules, 'mateu-ui').split('\n')).toEqual([
            'mateu-ui { --aura-contrast-level: 1 }',
            'mateu-ui { --aura-neutral: x }',
            '@supports (color: hsl(0 0 0)) { mateu-ui { --aura-accent-surface: oklch(1 0 0) } }',
            '@media (pointer: coarse) { mateu-ui { --aura-base-size: 18 } }',
        ])
    })

    it('keeps an !important flag', () => {
        expect(customProperties(style({ '--a': ' 1 ', b: '2' }, ['--a']))).toBe('--a: 1 !important')
    })
})
