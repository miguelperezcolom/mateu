// A combobox whose options are suggestions (`allowCustomValue`): what a confirmed text makes of its
// value — 1:1 with React Native's core/customValues.ts (conformance/client/custom-values.json).

/** The value a typed text means: the option with that label (or value), else the text itself where
 *  the field allows it, else nothing (null). */
export function typedPickOf(options, allow, typed) {
  const text = String(typed ?? '').trim()
  if (!text) return null
  const lower = text.toLowerCase()
  const option = (options || []).find((o) => String(o.label ?? o.value).toLowerCase() === lower)
    ?? (options || []).find((o) => String(o.value) === text)
  if (option) return String(option.value)
  return allow ? text : null
}

/** The field's value after `typed`: a list gets one more element, a single value is replaced;
 *  unchanged where the text means nothing or is there already. */
export function typedValue(options, value, multiple, allow, typed) {
  const pick = typedPickOf(options, allow, typed)
  if (pick === null) return value
  if (!multiple) return pick
  const list = Array.isArray(value) ? value : []
  return list.some((v) => String(v) === pick) ? list : [...list, pick]
}

/** What the combobox holds (free texts as JET leaves them) as the value to send: trimmed, an
 *  option's label as the option, nothing blank nor twice. */
export function freeValueOf(options, multiple, raw) {
  if (!multiple) return raw == null ? raw : typedPickOf(options, true, raw) ?? ''
  const list = Array.isArray(raw) ? raw : raw == null || raw === '' ? [] : [raw]
  return list.reduce((value, typed) => typedValue(options, value, true, true, typed), [])
}
