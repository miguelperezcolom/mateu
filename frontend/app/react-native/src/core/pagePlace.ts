/**
 * Where each screen of the stack was left: a screen is unmounted while another is over it, and
 * coming back it started at its top. A screen that is OPENED still does.
 */
const places = new Map<string, number>();
let returning: string | null = null;

export const notePlace = (key: string, y: number): void => { places.set(key, y); };

/** The stack is going back to `key`. */
export const backTo = (key: string): void => { returning = key; };

export const placeToRestore = (key: string): number => (returning === key ? places.get(key) ?? 0 : 0);

/** The place has been given (or the user moved first). */
export const restored = (key: string): void => { if (returning === key) returning = null; };
