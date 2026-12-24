/**
 * The state an answer brings is, for most of its keys, the one its request carried: the server says it back. A field the
 * user went on editing while the answer was on its way holds something newer than that, and must not go back. A value the
 * server did change is another one, and wins. The same rule as the web renderer's (libs/mateu … infra/ui/echo.ts).
 */
type Json = Record<string, unknown>;

/** A value as text, however the server writes it back: the order of its keys, what is empty, a number as text or not,
 *  and the number it gives each row. */
const plain = (value: unknown): string => JSON.stringify(value, (key, v) => {
  if (key === '_rowNumber' || v === null || v === undefined || v === '') return undefined;
  if (typeof v === 'number') return String(v);
  if (typeof v === 'object' && !Array.isArray(v)) {
    return Object.fromEntries(Object.entries(v as object).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)));
  }
  return v;
}) ?? '';

/** Whether two values say the same, however each is written. */
export const sameText = (a: unknown, b: unknown): boolean => plain(a) === plain(b);

/** What a request left with, as text (what was sent is not to change with what is edited later), and the screen it left. */
export interface SentState { screen: string; text: string }

export function sentState(screen: string, state: Json): SentState | null {
  try {
    return { screen, text: JSON.stringify(state) };
  } catch {
    return null;
  }
}

/** The keys of an answer that only say back what its request carried, and hold something newer now. */
export function echoed(answered: Json, sent: SentState | null, screen: string, now: Json, edited: ReadonlySet<string>): string[] {
  if (!sent || sent.screen !== screen || edited.size === 0) return [];
  const before = JSON.parse(sent.text) as Json;
  // another record in the same form (save and go to the next): nothing here was typed for it
  if ('id' in answered && 'id' in before && plain(answered['id']) !== plain(before['id'])) return [];
  return Object.keys(answered).filter((key) => {
    if (!edited.has(key)) return false;
    const was = plain(before[key]);
    return plain(answered[key]) === was && plain(now[key]) !== was;
  });
}
