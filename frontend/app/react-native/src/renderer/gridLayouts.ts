/**
 * User-switchable result views (`gridLayouts` on the wire) in React Native: which layouts a listing
 * offers here, the one to draw, what a saved view does to it, and the user's choice — remembered per
 * listing scope (the route + the listing) and persisted per UI on the device (`PersistedScopes`:
 * AsyncStorage, localStorage on the web build), the RN counterpart of the web's
 * `mateu-grid-layouts` localStorage entry.
 */
import { chromeLanguageOf, type ChromeLanguage } from '../core/chromeLanguage.ts';
import { PersistedScopes } from './persistedScopes.ts';

/**
 * The layouts this renderer draws for the same rows: the table, the list, the cards and its
 * master/detail (on a phone, a list whose pressed row shows its detail under it). `tree` is a data
 * shape, not a view, and is never offered.
 */
export const RN_GRID_LAYOUTS: readonly string[] = ['table', 'list', 'cards', 'masterDetail'];

export interface GridLayoutChoices {
  /** two or more layouts, in the declared order — empty when the listing offers no choice here */
  offered: string[];
  /** the layout the listing opens with when the user chose none (the wire's `gridLayout`) */
  wireDefault: string;
}

const normalised = (layout: unknown): string => {
  const l = String(layout ?? '').trim();
  return l === 'card' ? 'cards' : l;
};

/**
 * The listing's choices: its `gridLayouts` this renderer draws (no duplicates); fewer than two = none.
 * The default is the declared `gridLayout` when it is one of them, else the table, else the first.
 */
export function gridLayoutChoicesOf(metadata: Record<string, unknown>, drawable: readonly string[] = RN_GRID_LAYOUTS): GridLayoutChoices {
  const declared = normalised(metadata['gridLayout'] ?? metadata['listingType']) || 'auto';
  const offered: string[] = [];
  for (const raw of Array.isArray(metadata['gridLayouts']) ? (metadata['gridLayouts'] as unknown[]) : []) {
    const l = normalised(raw);
    if (drawable.includes(l) && !offered.includes(l)) offered.push(l);
  }
  if (offered.length < 2) return { offered: [], wireDefault: declared };
  const wireDefault = offered.includes(declared) ? declared : declared === 'auto' && offered.includes('table') ? 'table' : offered[0]!;
  return { offered, wireDefault };
}

/** The layout to draw: the remembered choice when it is still offered, else the default. */
export const activeGridLayoutOf = (choices: GridLayoutChoices, remembered: string | undefined): string =>
  remembered && choices.offered.includes(remembered) ? remembered : choices.wireDefault;

/**
 * What applying a saved view does to the layout: the view's `_gridLayout` when offered, the default
 * when the view carries none, null = leave it (no choice here, or a layout no longer offered: dropped).
 */
export function gridLayoutOfView(choices: GridLayoutChoices, viewLayout: string | undefined): string | null {
  if (!choices.offered.length) return null;
  if (!viewLayout) return choices.wireDefault;
  return choices.offered.includes(viewLayout) ? viewLayout : null;
}

/** The layout a saved view keeps (layoutValuesOf writes it only when it is not the default). */
export const gridLayoutForView = (choices: GridLayoutChoices, active: string): string | undefined =>
  choices.offered.length ? active : undefined;

/** The user's result view per listing scope, persisted on the device. */
export class GridLayoutStore extends PersistedScopes<string> {
  constructor() {
    super('mateu-grid-layouts');
  }

  get(scope: string): string | undefined {
    const value = this.read(scope);
    return typeof value === 'string' && value ? value : undefined;
  }

  /** Remembers the choice; the listing's default (or none) forgets it. */
  set(scope: string, layout: string | undefined, defaultLayout?: string): void {
    this.write(scope, !layout || layout === defaultLayout ? undefined : layout);
  }
}

/** The process-wide store: the single-backend app's (each hub session owns its own). */
export const sharedGridLayouts = new GridLayoutStore();

/** The Material Community icon of each layout's toggle. */
export const GRID_LAYOUT_ICONS: Record<string, string> = {
  table: 'table',
  list: 'format-list-bulleted',
  cards: 'view-grid-outline',
  masterDetail: 'view-split-vertical',
};

export interface GridLayoutTexts {
  /** the switcher's name */
  viewAs: string;
  table: string;
  list: string;
  cards: string;
  masterDetail: string;
}

const TEXTS: Record<ChromeLanguage, GridLayoutTexts> = {
  en: { viewAs: 'View as', table: 'Table', list: 'List', cards: 'Cards', masterDetail: 'Master / detail' },
  es: { viewAs: 'Ver como', table: 'Tabla', list: 'Lista', cards: 'Tarjetas', masterDetail: 'Maestro / detalle' },
  fr: { viewAs: 'Afficher en', table: 'Tableau', list: 'Liste', cards: 'Cartes', masterDetail: 'Maître / détail' },
  de: { viewAs: 'Anzeigen als', table: 'Tabelle', list: 'Liste', cards: 'Karten', masterDetail: 'Master / Detail' },
  pt: { viewAs: 'Ver como', table: 'Tabela', list: 'Lista', cards: 'Cartões', masterDetail: 'Mestre / detalhe' },
  it: { viewAs: 'Visualizza come', table: 'Tabella', list: 'Elenco', cards: 'Schede', masterDetail: 'Master / dettaglio' },
};

/** The switcher's words in the app's language (the web catalogue's words: chromeTexts gridLayout*). */
export function gridLayoutTexts(locale: string | null | undefined): GridLayoutTexts {
  return TEXTS[chromeLanguageOf(locale)];
}

/** A layout's name ("Table", "List", "Cards", "Master / detail"). */
export function gridLayoutName(layout: string, locale: string | null | undefined): string {
  const t = gridLayoutTexts(locale) as unknown as Record<string, string>;
  return t[layout] ?? layout;
}
