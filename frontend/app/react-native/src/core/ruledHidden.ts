/**
 * What the rules of a view hid, keyed `<id>.hidden` as the web renderer reads it from the data: a
 * component whose id is a member's name, or a field by its name (isSectionEmptied reads this).
 */
export const ruledHidden = (
  fieldAttributes: Record<string, Record<string, unknown> | undefined> | undefined,
  state?: Record<string, unknown> | null,
  data?: unknown,
): Record<string, boolean> => {
  const out: Record<string, boolean> = {};
  for (const from of [data as Record<string, unknown> | null | undefined, state]) {
    for (const [key, value] of Object.entries(from ?? {})) {
      if (key.endsWith('.hidden') && value === true) out[key] = true;
    }
  }
  for (const [id, attrs] of Object.entries(fieldAttributes ?? {})) {
    if (attrs && 'hidden' in attrs) {
      if (attrs['hidden']) out[`${id}.hidden`] = true;
      else delete out[`${id}.hidden`];
    }
  }
  return out;
};
