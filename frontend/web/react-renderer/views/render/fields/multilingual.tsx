import React, { useEffect, useRef, useState } from 'react'
import { Button, Checkbox, SegmentedControl, Text, TextInput, Textarea } from '@kit'
import {
  initialLanguage, isWritten, languageName, mergeTranslations, multilingualConfigOf, preferredText, requestTranslations,
  snapshotOf, textsOf, translateParameters, translationTargets, withText, type Texts,
} from '@rn/core/multilingual'
import { tx } from '@mr/i18n/texts'
import type { useController } from '@mr/render/ViewHost'

const uiLocale = () => (typeof document !== 'undefined' && document.documentElement.lang) || undefined

/**
 * `@Multilingual` (stereotype `multilingual`, EXPERIMENTAL) on the React renderers: ONE field — a
 * language switch (the UI's language first), "show all languages", and — while the server offers
 * it (`translateActionId`) — Translate and an "auto" switch. Rules from libs/mateu multilingual.ts
 * (through the React Native core): a translation lands only on a language that still holds what
 * it held when it was asked, and auto never writes over a language a person wrote.
 * `onLanguage` tells the field's @FieldAction buttons which language is on screen.
 */
export function MultilingualField({ fieldId, label, value, attributes, editable, required, invalid, controller, onChange, onLanguage, a11y }: {
  fieldId: string
  label: string
  value: unknown
  attributes: unknown
  editable: boolean
  required: boolean
  invalid: boolean
  controller: ReturnType<typeof useController>
  onChange: (texts: Texts) => void
  onLanguage?: (language: string) => void
  a11y?: { 'aria-labelledby'?: string; 'aria-describedby'?: string }
}) {
  const config = multilingualConfigOf(attributes)
  const languages = config.languages
  const texts = textsOf(value)
  const latest = useRef(texts)
  latest.current = texts
  const [chosen, setChosen] = useState<string | undefined>(undefined)
  const [showAll, setShowAll] = useState(false)
  const [machine, setMachine] = useState<Set<string>>(new Set())
  const [auto, setAuto] = useState<boolean | undefined>(undefined)
  const [translating, setTranslating] = useState(false)
  const [failed, setFailed] = useState(false)
  const current = chosen && languages.includes(chosen) ? chosen : initialLanguage(languages, uiLocale())
  const canTranslate = editable && !!config.translateActionId && config.translatable && languages.length > 1
  const autoOn = auto ?? config.autoTranslate

  const pick = (language: string) => setChosen(language)
  // the @FieldAction buttons are told the language on screen — the first one too
  useEffect(() => { onLanguage?.(current) }, [current, onLanguage])

  const typed = (language: string, text: string) => {
    if (machine.has(language)) setMachine((m) => { const n = new Set(m); n.delete(language); return n })
    onChange(withText(latest.current, language, text))
  }

  const translate = (source: string, explicit: boolean) => {
    const now = latest.current
    if (!canTranslate || translating || !isWritten(now[source])) return
    const targets = translationTargets(config, source, now, machine, explicit)
    if (!targets.length) return
    const asked = snapshotOf(now, targets)
    setTranslating(true)
    setFailed(false)
    requestTranslations(controller, config.translateActionId!, translateParameters(now[source], source, targets))
      .then((translations) => {
        if (!translations) { setFailed(true); return }
        const merged = mergeTranslations(latest.current, machine, translations, asked)
        setMachine(merged.machine)
        if (merged.changed) onChange(merged.texts)
      })
      .catch(() => setFailed(true))
      .finally(() => setTranslating(false))
  }

  const committed = (language: string) => {
    if (autoOn && canTranslate && !machine.has(language)) translate(language, false)
  }

  const input = (language: string) => {
    const name = languageName(language, uiLocale())
    const props = {
      value: texts[language] ?? '',
      lang: language,
      'aria-label': label ? `${label} (${name})` : name,
      'aria-describedby': a11y?.['aria-describedby'],
      'aria-required': required && language === languages[0] ? true : undefined,
      placeholder: tx('multilingualMissing'),
      validationStatus: invalid && language === languages[0] ? 'error' as const : undefined,
      block: true,
      onBlur: () => committed(language),
    }
    return config.multiline
      ? <Textarea {...props} rows={3} onChange={(e) => typed(language, e.target.value)} />
      : <TextInput {...props} onChange={(e) => typed(language, e.target.value)} />
  }

  const mark = (language: string) => machine.has(language)
    ? <Text size="small" className="mateu-multilingual-machine" style={{ marginInlineStart: 'var(--base-size-4)', padding: '0 var(--base-size-4)', borderRadius: 'var(--borderRadius-small, 4px)', background: 'var(--bgColor-accent-muted, rgba(9, 105, 218, 0.1))', color: 'var(--fgColor-accent, #0969da)', textTransform: 'uppercase' }}><span title={tx('multilingualMachine')}>auto</span></Text> // i18n-ok
    : null

  const bar = (languages.length > 1 || canTranslate) && (
    <div className="mateu-multilingual-bar" style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 'var(--base-size-8)', marginBottom: 'var(--base-size-4)' }}>
      {languages.length > 1 && !showAll && (
        <SegmentedControl aria-label={tx('multilingualLanguage')} size="small" onChange={(i) => pick(languages[i])}>
          {languages.map((l) => (
            <SegmentedControl.Button key={l} selected={l === current} aria-label={languageName(l, uiLocale())}>
              {`${l.toUpperCase()}${machine.has(l) ? '*' : ''}`}
            </SegmentedControl.Button>
          ))}
        </SegmentedControl>
      )}
      {languages.length > 1 && (
        <Button size="small" variant="invisible" aria-pressed={showAll} onClick={() => setShowAll(!showAll)}>
          {tx(showAll ? 'multilingualShowOne' : 'multilingualShowAll')}
        </Button>
      )}
      {canTranslate && (
        <>
          <Button size="small" disabled={translating || !isWritten(texts[current])}
            title={tx('multilingualTranslateFrom', { language: languageName(current, uiLocale()) })}
            onClick={() => translate(current, true)}>
            {tx(translating ? 'multilingualTranslating' : 'multilingualTranslate')}
          </Button>
          <label style={{ display: 'inline-flex', alignItems: 'center', gap: 'var(--base-size-4)' }}>
            <Checkbox checked={autoOn} onChange={(e) => setAuto(e.target.checked)} />
            <Text size="small">{tx('multilingualAuto')}</Text>
          </label>
        </>
      )}
    </div>
  )

  if (!editable) {
    return (
      <div {...a11y}>
        {bar}
        {showAll
          ? <dl style={{ margin: 0 }}>{languages.map((l) => (
            <React.Fragment key={l}>
              <dt><Text size="small" style={{ color: 'var(--fgColor-muted)' }}>{languageName(l, uiLocale())}</Text></dt>
              <dd lang={l} style={{ margin: '0 0 var(--base-size-4) 0', whiteSpace: 'pre-wrap' }}>{texts[l] || '—'}</dd>
            </React.Fragment>))}</dl>
          : <div lang={current} style={{ whiteSpace: 'pre-wrap' }}><Text>{preferredText(texts, current) || '—'}</Text></div>}
      </div>
    )
  }
  return (
    <div>
      {bar}
      {showAll
        ? <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--base-size-4)' }}>
          {languages.map((l) => (
            <div key={l} style={{ display: 'flex', gap: 'var(--base-size-8)', alignItems: 'flex-start' }}>
              <Text size="small" style={{ flex: '0 0 7rem', paddingTop: 'var(--base-size-8)', color: 'var(--fgColor-muted)' }}>{languageName(l, uiLocale())}{mark(l)}</Text>
              <div style={{ flex: 1, minWidth: 0 }}>{input(l)}</div>
            </div>
          ))}
        </div>
        : <div style={{ display: 'flex', gap: 'var(--base-size-8)', alignItems: 'center' }}>
          <div style={{ flex: 1, minWidth: 0 }}>{input(current)}</div>{mark(current)}
        </div>}
      {failed && <Text as="p" size="small" className="mateu-field-error" role="alert">{tx('multilingualTranslateFailed')}</Text>}
    </div>
  )
}
