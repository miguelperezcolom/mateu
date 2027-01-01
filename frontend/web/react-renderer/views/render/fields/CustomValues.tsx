import React, { useId, useState } from 'react'
import { TextInput, Token } from '@kit'
import type { WidgetOption } from '@rn/core/fieldOptions'
import { typedValue } from '@rn/core/customValues'
import type { A11y } from './ChoiceAnchor'

// A design system whose text input takes no datalist (or has a free-text box of its own) overrides this file.

export interface CustomValuesProps {
  options: WidgetOption[]; value: unknown; multiple: boolean; onChange: (v: unknown) => void
  a11y?: A11y; inputRef?: React.Ref<HTMLElement>; placeholder?: string
}

const labelOf = (options: WidgetOption[], v: unknown) => options.find((o) => String(o.value) === String(v))?.label ?? String(v)

/**
 * A combobox whose options are only suggestions (`@AllowCustomValue`): a text box proposing them.
 * One value: what is written is the value. Several: Enter (or leaving the box) adds what is written,
 * each picked value a token to remove.
 */
export function CustomValues({ options, value, multiple, onChange, a11y, inputRef, placeholder }: CustomValuesProps) {
  const listId = useId()
  const [draft, setDraft] = useState<string | null>(null)
  const picked = Array.isArray(value) ? value.map(String) : []
  const shown = draft ?? (multiple || value === undefined || value === null || value === '' ? '' : labelOf(options, value))
  const add = () => {
    if (draft === null) return
    const next = typedValue(options, picked, true, true, draft)
    setDraft(null)
    if (next !== picked) onChange(next)
  }
  return (
    <div style={{ display: 'grid', gap: 'var(--base-size-4)', minWidth: 0 }}>
      {multiple && picked.length > 0 && (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 'var(--base-size-4)' }}>
          {picked.map((v) => <Token key={v} text={labelOf(options, v)} onRemove={() => onChange(picked.filter((p) => p !== v))} />)}
        </div>
      )}
      <TextInput
        ref={inputRef as never} block {...({ list: listId } as object)} autoComplete="off" value={shown} placeholder={placeholder} {...a11y}
        onChange={(e: React.ChangeEvent<HTMLInputElement>) => {
          const text = e.target.value
          setDraft(text)
          if (!multiple) onChange(text.trim() ? typedValue(options, '', false, true, text) : '')
        }}
        onKeyDown={(e: React.KeyboardEvent) => {
          if (e.key !== 'Enter' || e.nativeEvent.isComposing) return
          e.preventDefault()
          if (multiple) add()
          else setDraft(null)
        }}
        onBlur={() => (multiple ? add() : setDraft(null))}
      />
      <datalist id={listId}>
        {options.filter((o) => !picked.includes(String(o.value))).map((o) => <option key={o.value} value={o.label} />)}
      </datalist>
    </div>
  )
}
