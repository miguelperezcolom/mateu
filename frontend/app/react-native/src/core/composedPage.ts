/**
 * The page of a COMPOSED archetype (a Dashboard, a SmartSearchPage, an ItemOverview): its tree has
 * no Page, so nothing drew its title — the screen started straight with the KPI band or the search
 * box. Such a page names itself through its window title (SetWindowTitle, sent on every route load);
 * here it becomes the page's own title, so each design system draws it with its page header. The
 * rule — which pages, what already names one — is libs/mateu's `needsComposedHeading`.
 */

type Json = Record<string, unknown>;

/** The page types of the composed archetypes. */
const COMPOSED_TYPES = new Set(['dashboard', 'collection', 'detail']);

/** What already names the page. */
const NAMING_TYPES = new Set(['Page', 'App', 'HeroSection', 'EntityHeader', 'Wizard']);

const metaOf = (node: unknown): Json => ((node as Json | null | undefined)?.['metadata'] as Json | undefined) ?? {};
const said = (v: unknown): boolean => typeof v === 'string' && v.trim() !== '';

function named(node: unknown, depth = 0): boolean {
  if (!node || typeof node !== 'object' || depth > 12) return false;
  const n = node as Json;
  const meta = metaOf(n);
  const type = String(meta['type'] ?? '');
  if (NAMING_TYPES.has(type)) return true;
  if ((type === 'Crud' || type === 'Form') && (said(meta['title']) || said(meta['titlePlaceholder']) || meta['noHeader'] === true)) return true;
  if (type === 'Text') {
    if (typeof n['id'] === 'string' && n['id'].endsWith('page-title')) return true;
    if ((meta['container'] === 'h1' || meta['container'] === 'h2') && said(meta['text'])) return true;
  }
  // an island names only itself
  if (depth > 0 && n['type'] === 'ServerSide') return false;
  return ((n['children'] as unknown[] | undefined) ?? []).some((c) => named(c, depth + 1));
}

/** Marks the title this module gave: a later window title replaces it. */
const GIVEN = 'titleFromWindow';

/** `root` — what a ServerSide answer draws — with the window's title when nothing in it names the page. */
export function composedPage(serverSide: unknown, root: unknown, windowTitle: string): unknown {
  const envelope = (serverSide as Json | null | undefined) ?? {};
  const pageType = String(envelope['pageType'] ?? '');
  if (!windowTitle.trim() || !COMPOSED_TYPES.has(pageType) || String(envelope['route'] ?? '').includes('_embeddedMediator') || named(root)) return root;
  const own = metaOf(root);
  // a listing or a form has a header of its own: it only lacks the title
  if (own['type'] === 'Crud' || own['type'] === 'Form') {
    return { ...(root as Json), metadata: { ...own, title: windowTitle, [GIVEN]: true } };
  }
  return { type: 'ClientSide', metadata: { type: 'Page', title: windowTitle, pageType, [GIVEN]: true }, children: [root] };
}

/** The same page under another window title; undefined when its title is its own. */
export function retitled(root: unknown, windowTitle: string): unknown {
  const own = metaOf(root);
  if (own[GIVEN] !== true || own['title'] === windowTitle) return undefined;
  return { ...(root as Json), metadata: { ...own, title: windowTitle } };
}
