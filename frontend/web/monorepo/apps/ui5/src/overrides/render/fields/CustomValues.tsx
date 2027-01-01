import React, { useState } from 'react'
import { Input, SuggestionItem, Token, Tokenizer } from '@ui5/webcomponents-react'
import { typedValue } from '@rn/core/customValues'
import type { CustomValuesProps } from '@mr/views/render/fields/CustomValues'
export type { CustomValuesProps }

/**
 * Fiori's override of views/render/fields/CustomValues.tsx (`@AllowCustomValue`): ui5-input takes no
 * datalist, so the options are its own suggestions; several values are tokens above it.
 */
export function CustomValues({ options, value, multiple, onChange, a11y, inputRef, placeholder }: CustomValuesProps) {
  const [draft, setDraft] = useState<string | null>(null)
  const picked = Array.isArray(value) ? value.map(String) : []
  const labelOf = (v: unknown) => options.find((o) => String(o.value) === String(v))?.label ?? String(v)
  const shown = draft ?? (multiple || value === undefined || value === null || value === '' ? '' : labelOf(value))
  const add = (text: string | null) => {
    if (text === null) return
    const next = typedValue(options, picked, true, true, text)
    setDraft(null)
    if (next !== picked) onChange(next)
  }
  const typed = (text: string) => {
    setDraft(text)
    if (!multiple) onChange(text.trim() ? typedValue(options, '', false, true, text) : '')
  }
  return (
    <div style={{ display: 'grid', gap: '0.25rem', minWidth: 0 }}>
      {multiple && picked.length > 0 && (
        <Tokenizer onTokenDelete={(e: CustomEvent<{ tokens: HTMLElement[] }>) => {
          const gone = e.detail.tokens.map((t) => t.getAttribute('data-value'))
          onChange(picked.filter((v) => !gone.includes(v)))
        }}>
          {picked.map((v) => <Token key={v} data-value={v} text={labelOf(v)} />)}
        </Tokenizer>
      )}
      <Input ref={inputRef as never} value={shown} placeholder={placeholder} showSuggestions style={{ width: '100%' }}
        accessibleNameRef={a11y?.['aria-labelledby']} valueState={a11y?.['aria-invalid'] ? 'Negative' : 'None'}
        onInput={(e: Event) => typed((e.target as HTMLInputElement).value)}
        onChange={(e: Event) => { const text = (e.target as HTMLInputElement).value; if (multiple) { add(text); (e.target as HTMLInputElement).value = '' } else setDraft(null) }}>
        {options.filter((o) => !picked.includes(String(o.value))).map((o) => <SuggestionItem key={o.value} text={o.label} />)}
      </Input>
    </div>
  )
}
