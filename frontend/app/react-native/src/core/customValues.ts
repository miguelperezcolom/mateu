/** A combobox whose options are suggestions (`allowCustomValue`): what a confirmed text makes of its value. */
export interface TypedOption { value: unknown; label?: unknown }

/** The value a text typed and confirmed means: the option with that label (or value), else the text
 *  itself where the field allows it, else nothing. */
export function typedPick(options: readonly TypedOption[], allow: boolean, typed: string): string | null {
  const text = String(typed ?? '').trim();
  if (!text) return null;
  const lower = text.toLowerCase();
  const option = options.find((o) => String(o.label ?? o.value).toLowerCase() === lower) ?? options.find((o) => String(o.value) === text);
  if (option) return String(option.value);
  return allow ? text : null;
}

/** The field's value after `typed`: a list gets one more element, a single value is replaced; unchanged
 *  where the text means nothing or is there already. */
export function typedValue(options: readonly TypedOption[], value: unknown, multiple: boolean, allow: boolean, typed: string): unknown {
  const pick = typedPick(options, allow, typed);
  if (pick === null) return value;
  if (!multiple) return pick;
  const list = Array.isArray(value) ? value : [];
  return list.some((v) => String(v) === pick) ? list : [...list, pick];
}

/** The options plus one for each value that is none of them (what was typed), so it shows as picked. */
export function withTypedOptions<T extends { value: unknown; label: string }>(options: T[], values: readonly string[]): (T | { value: string; label: string })[] {
  const typed = values.filter((v) => v !== '' && !options.some((o) => String(o.value) === v));
  return typed.length ? [...options, ...typed.map((v) => ({ value: v, label: v }))] : options;
}
