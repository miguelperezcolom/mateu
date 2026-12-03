// A text written in several languages (@Multilingual, stereotype `multilingual`; EXPERIMENTAL).
//
// The rules are a JS port of libs/mateu `infra/ui/multilingual.ts` (the bridge is one concatenated
// script: it cannot import the TS file) — same names, same cases (test-dom.mjs runs them): the UI's
// language first; a translation lands on a language only while it still holds what it held when it
// was asked; "auto" fills the empty or machine-filled languages, never one a person wrote.
//
// JET has no such field, so it is `<mateu-multilingual-field>` (light DOM, Redwood classes): a
// language switch (oj-style segmented buttons), "show all languages", and — while the server offers
// it (`translateActionId`) — Translate and an "auto" switch. The value (an object) and the field's
// attributes come as JSON in data-texts / data-attributes (a VB binding cannot stringify); an edit
// leaves as `valueChanged` {value: object, updatedFrom: 'internal'}, like every Mateu input here.
// A translation is a direct call (runMateuAction, like a lookup's options): the bridge notes after
// every reduction which context owns each multilingual field (setMultilingualContexts) and the shell
// gives the base (setMultilingualBase). `data-language` on the host tells @FieldAction the language.
import { chromeText } from './i18n.mjs'

const mlAttribute = (attributes, key) => {
  if (!attributes) return undefined
  if (Array.isArray(attributes)) {
    const pair = attributes.find((a) => a && a.key == key) // eslint-disable-line eqeqeq
    return pair && pair.value != null ? String(pair.value) : undefined
  }
  return attributes[key] != null ? String(attributes[key]) : undefined
}

export function parseLanguages(raw) {
  const out = []
  for (const part of String(raw || '').split(',')) {
    const language = part.trim()
    if (language && !out.includes(language)) out.push(language)
  }
  return out
}

export function multilingualConfigOf(attributes) {
  const languages = parseLanguages(mlAttribute(attributes, 'languages'))
  const action = (mlAttribute(attributes, 'translateActionId') || '').trim()
  return {
    languages: languages.length ? languages : ['en'],
    multiline: mlAttribute(attributes, 'multiline') === 'true',
    translatable: mlAttribute(attributes, 'translatable') !== 'false',
    autoTranslate: mlAttribute(attributes, 'autoTranslate') === 'true',
    translateActionId: action || undefined,
  }
}

export function multilingualTextsOf(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {}
  const out = {}
  for (const [language, text] of Object.entries(value)) if (text != null) out[language] = String(text)
  return out
}

export const isWrittenText = (text) => !!text && /\S/.test(text)

const primaryOf = (tag) => String(tag).split(/[-_]/)[0].toLowerCase()

export function initialLanguage(languages, uiLocale) {
  const wanted = uiLocale && String(uiLocale).trim()
  if (wanted) {
    if (languages.includes(wanted)) return wanted
    const match = languages.find((l) => primaryOf(l) === primaryOf(wanted))
    if (match) return match
  }
  return languages[0] || 'en'
}

export function preferredText(texts, language) {
  if (language && isWrittenText(texts[language])) return texts[language]
  if (language) {
    const match = Object.keys(texts).find((l) => primaryOf(l) === primaryOf(language) && isWrittenText(texts[l]))
    if (match) return texts[match]
  }
  return Object.values(texts).find(isWrittenText) || ''
}

export function withText(texts, language, text) {
  const out = { ...texts }
  if (text === '') delete out[language]
  else out[language] = text
  return out
}

export function translationTargets(config, source, texts, machine, explicit) {
  const others = config.languages.filter((l) => l !== source)
  const open = others.filter((l) => !isWrittenText(texts[l]) || machine.has(l))
  return open.length || !explicit ? open : others
}

export function translationsOf(answer) {
  for (const fragment of (answer && answer.fragments) || []) {
    const found = fragment && fragment.data && fragment.data._translations
    if (found && typeof found === 'object') return multilingualTextsOf(found)
  }
  return {}
}

export function snapshotOf(texts, targets) {
  const out = {}
  for (const language of targets) out[language] = texts[language] || ''
  return out
}

export function mergeTranslations(texts, machine, translations, asked) {
  const out = { ...texts }
  const marks = new Set(machine)
  let changed = false
  for (const [language, translated] of Object.entries(translations)) {
    if (!(language in asked)) continue
    if ((texts[language] || '') !== asked[language]) continue
    if (!isWrittenText(translated) || out[language] === translated) continue
    out[language] = translated
    marks.add(language)
    changed = true
  }
  return { texts: out, machine: marks, changed }
}

export function languageName(code, uiLocale) {
  try {
    const name = new Intl.DisplayNames([uiLocale || 'en'], { type: 'language' }).of(code)
    if (name && name !== code) return name.charAt(0).toLocaleUpperCase(uiLocale || 'en') + name.slice(1)
  } catch (e) {
    // an unknown tag or no Intl.DisplayNames: the code
  }
  return code
}

/** The widget flags of a multilingual field (rowEditor's extraWidgetOf), or null. */
export function multilingualWidgetOf(f, value) {
  if (!f || f.stereotype !== 'multilingual') return null
  return {
    isMultilingual: true,
    multilingualTexts: JSON.stringify(multilingualTextsOf(value)),
    multilingualAttributes: JSON.stringify(Array.isArray(f.attributes) ? f.attributes : []),
  }
}

// ── who answers a field's translation ─────────────────────────────────────────────────────────

let multilingualOwners = new Map()
let multilingualBase = ''

/** The context (host or an on-screen surface) owning each multilingual field, after a reduction. */
export function setMultilingualContexts(reg, hostId = '__root__', fieldsOf = () => []) {
  const contexts = (reg && reg.contexts) || {}
  const owners = new Map()
  const note = (ctx) => {
    if (!ctx || !ctx.tree) return
    for (const f of fieldsOf(ctx.tree)) {
      if (f && f.stereotype === 'multilingual' && f.fieldId && !owners.has(f.fieldId)) owners.set(f.fieldId, ctx)
    }
  }
  note(contexts[hostId])
  for (const [id, ctx] of Object.entries(contexts)) if (id !== hostId) note(ctx)
  multilingualOwners = owners
}

export function setMultilingualBase(base) { multilingualBase = base || '' }

let multilingualCall = null

/** How a translation reaches the server: (base, ctx, actionId, parameters) → increment. */
export function setMultilingualCall(fn) { multilingualCall = typeof fn === 'function' ? fn : null }

/** Asks for a field's translations; resolves with them (null when none came back). */
export async function requestTranslations(fieldId, actionId, parameters) {
  const ctx = multilingualOwners.get(fieldId)
  if (!ctx || !multilingualCall) return null
  const answer = await multilingualCall(multilingualBase, ctx, actionId, parameters)
  const texts = translationsOf(answer)
  return Object.keys(texts).length ? texts : null
}

function sameTexts(texts, json) {
  let other
  try { other = multilingualTextsOf(JSON.parse(json || '{}')) } catch (e) { return false }
  const keys = Object.keys(texts)
  return keys.length === Object.keys(other).length && keys.every((k) => texts[k] === other[k])
}

// ── the element ───────────────────────────────────────────────────────────────────────────────

const uiLocaleNow = () => (typeof document !== 'undefined' && document.documentElement && document.documentElement.lang) || undefined

export function defineMultilingualField(win = typeof window !== 'undefined' ? window : null) {
  if (!win || !win.customElements || win.customElements.get('mateu-multilingual-field')) return
  const doc = win.document
  class MateuMultilingualField extends win.HTMLElement {
    static get observedAttributes() { return ['data-texts', 'data-attributes', 'readonly', 'required', 'aria-label'] }
    constructor() {
      super()
      this.machine = new Set()
      this.showAll = false
      this.auto = undefined
      this.translating = false
      this.failed = false
      this.chosen = undefined
      this.own = null
    }
    connectedCallback() { this.render() }
    attributeChangedCallback(name, before, after) {
      if (!this.isConnected) return
      // the page binding back what this field just emitted: nothing to redraw (a redraw would take
      // the focus out of the input being typed in)
      if (name === 'data-texts' && this.own && sameTexts(this.own, after)) return
      this.own = null
      this.render()
    }
    get config() {
      let attributes = []
      try { attributes = JSON.parse(this.getAttribute('data-attributes') || '[]') } catch (e) { attributes = [] }
      return multilingualConfigOf(attributes)
    }
    get texts() {
      if (this.own) return this.own
      try { return multilingualTextsOf(JSON.parse(this.getAttribute('data-texts') || '{}')) } catch (e) { return {} }
    }
    get readOnly() { const r = this.getAttribute('readonly'); return r != null && r !== 'false' }
    get current() {
      const languages = this.config.languages
      return this.chosen && languages.includes(this.chosen) ? this.chosen : initialLanguage(languages, uiLocaleNow())
    }
    get canTranslate() {
      const c = this.config
      return !this.readOnly && !!c.translateActionId && c.translatable && c.languages.length > 1
    }
    get autoOn() { return this.auto !== undefined ? this.auto : this.config.autoTranslate }
    emit(texts) {
      this.own = texts
      this.dispatchEvent(new win.CustomEvent('valueChanged', {
        detail: { value: texts, previousValue: null, updatedFrom: 'internal' }, bubbles: true }))
    }
    typed(language, text) {
      // kept here while typing; it leaves on `change` (blur / Enter), like mateu-markup-field
      this.machine.delete(language)
      this.own = withText(this.texts, language, text)
    }
    committed(language) {
      this.emit(this.texts)
      if (this.autoOn && this.canTranslate && !this.machine.has(language)) this.translate(language, false)
    }
    translate(source, explicit) {
      const config = this.config
      const texts = this.texts
      if (!this.canTranslate || this.translating || !isWrittenText(texts[source])) return
      const targets = translationTargets(config, source, texts, this.machine, explicit)
      if (!targets.length) return
      const asked = snapshotOf(texts, targets)
      this.translating = true
      this.failed = false
      this.render()
      requestTranslations(this.getAttribute('data-field-id') || '', config.translateActionId,
        { _text: texts[source], _from: source, _targets: targets })
        .then((translations) => {
          if (!translations) { this.failed = true; return }
          const merged = mergeTranslations(this.texts, this.machine, translations, asked)
          this.machine = merged.machine
          if (merged.changed) this.emit(merged.texts)
        }, () => { this.failed = true })
        .then(() => { this.translating = false; this.render() })
    }
    button(text, cls, onClick) {
      const b = doc.createElement('button')
      b.type = 'button'
      b.className = cls
      b.textContent = text
      b.addEventListener('click', onClick)
      return b
    }
    input(language) {
      const config = this.config
      const name = languageName(language, uiLocaleNow())
      const label = this.getAttribute('aria-label') || ''
      const el = doc.createElement(config.multiline ? 'textarea' : 'input')
      if (config.multiline) el.rows = 3
      else el.type = 'text'
      el.className = 'mateu-multilingual-input oj-text-field-input'
      el.lang = language
      el.value = this.texts[language] || ''
      el.placeholder = chromeText('multilingualMissing')
      el.setAttribute('aria-label', label ? `${label} (${name})` : name)
      const required = this.getAttribute('required')
      if (required != null && required !== 'false' && language === config.languages[0]) el.setAttribute('aria-required', 'true')
      el.addEventListener('input', () => this.typed(language, el.value))
      el.addEventListener('change', () => this.committed(language))
      return el
    }
    mark(language) {
      if (!this.machine.has(language)) return null
      const span = doc.createElement('span')
      span.className = 'mateu-multilingual-machine'
      span.title = chromeText('multilingualMachine')
      span.textContent = 'auto'
      return span
    }
    render() {
      const config = this.config
      const languages = config.languages
      const texts = this.texts
      const current = this.current
      this.setAttribute('data-language', current)
      this.textContent = ''
      this.classList.add('mateu-multilingual-field')
      const several = languages.length > 1
      if (several || this.canTranslate) {
        const bar = doc.createElement('div')
        bar.className = 'mateu-multilingual-bar'
        if (several && !this.showAll) {
          const tabs = doc.createElement('div')
          tabs.className = 'mateu-multilingual-langs'
          tabs.setAttribute('role', 'tablist')
          tabs.setAttribute('aria-label', chromeText('multilingualLanguage'))
          for (const language of languages) {
            const tab = this.button(language.toUpperCase() + (this.machine.has(language) ? '*' : ''), 'mateu-multilingual-lang',
              () => { this.chosen = language; this.render() })
            tab.setAttribute('role', 'tab')
            tab.setAttribute('aria-selected', language === current ? 'true' : 'false')
            tab.setAttribute('data-written', isWrittenText(texts[language]) ? 'true' : 'false')
            tab.title = languageName(language, uiLocaleNow())
            tabs.appendChild(tab)
          }
          bar.appendChild(tabs)
        }
        if (several) {
          const all = this.button(chromeText(this.showAll ? 'multilingualShowOne' : 'multilingualShowAll'), 'mateu-multilingual-link',
            () => { this.showAll = !this.showAll; this.render() })
          all.setAttribute('aria-pressed', this.showAll ? 'true' : 'false')
          bar.appendChild(all)
        }
        if (this.canTranslate) {
          const translate = this.button(chromeText(this.translating ? 'multilingualTranslating' : 'multilingualTranslate'),
            'mateu-multilingual-translate', () => this.translate(current, true))
          translate.disabled = this.translating || !isWrittenText(texts[current])
          translate.title = chromeText('multilingualTranslateFrom', { language: languageName(current, uiLocaleNow()) })
          if (this.translating) translate.setAttribute('aria-busy', 'true')
          bar.appendChild(translate)
          const auto = doc.createElement('label')
          auto.className = 'mateu-multilingual-auto'
          const box = doc.createElement('input')
          box.type = 'checkbox'
          box.checked = this.autoOn
          box.addEventListener('change', () => { this.auto = box.checked })
          auto.appendChild(box)
          auto.appendChild(doc.createTextNode(chromeText('multilingualAuto')))
          bar.appendChild(auto)
        }
        this.appendChild(bar)
      }
      if (this.readOnly) {
        if (this.showAll) {
          const dl = doc.createElement('dl')
          dl.className = 'mateu-multilingual-all'
          for (const language of languages) {
            const dt = doc.createElement('dt')
            dt.textContent = languageName(language, uiLocaleNow())
            const dd = doc.createElement('dd')
            dd.lang = language
            dd.textContent = texts[language] || '—'
            dl.appendChild(dt)
            dl.appendChild(dd)
          }
          this.appendChild(dl)
        } else {
          const text = doc.createElement('div')
          text.className = 'mateu-multilingual-text'
          text.lang = current
          text.textContent = preferredText(texts, current) || '—'
          this.appendChild(text)
        }
        return
      }
      const rows = this.showAll ? languages : [current]
      for (const language of rows) {
        const row = doc.createElement('div')
        row.className = 'mateu-multilingual-row'
        if (this.showAll) {
          const name = doc.createElement('span')
          name.className = 'mateu-multilingual-name'
          name.textContent = languageName(language, uiLocaleNow())
          row.appendChild(name)
        }
        row.appendChild(this.input(language))
        const mark = this.mark(language)
        if (mark) row.appendChild(mark)
        this.appendChild(row)
      }
      if (this.failed) {
        const error = doc.createElement('div')
        error.className = 'mateu-multilingual-error'
        error.setAttribute('role', 'alert')
        error.textContent = chromeText('multilingualTranslateFailed')
        this.appendChild(error)
      }
    }
  }
  win.customElements.define('mateu-multilingual-field', MateuMultilingualField)
}
