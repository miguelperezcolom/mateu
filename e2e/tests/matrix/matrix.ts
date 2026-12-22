import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import type { TestInfo } from '@playwright/test';
import type { Finding } from '../ux/checks';
import { RENDERERS, type Renderer, type RendererId } from '../ux/renderers';

/**
 * Shared pieces of the conformance matrix (conformance/matrix/README.md): which renderer × backend
 * a Playwright project stands for, the gallery pages, the views each page is seen in, and the
 * ratchet (known findings per renderer — the SAME baseline for every backend, so a finding that
 * shows on one backend only is a new finding: the backends must not change what a renderer draws).
 */
export interface GalleryPage { route: string; title: string; group: string; tasks: { id: string; trigger: string | null }[]; skip: string[] }

const repo = path.resolve(__dirname, '..', '..', '..');
export const GALLERY: GalleryPage[] = JSON.parse(
  execFileSync(process.execPath, [path.join(repo, 'conformance', 'matrix', 'gallery.mjs'), '--list'], { encoding: 'utf8' }),
);

/** The wire's component types (backend/shared/uidl/wire-schema.json). */
const WIRE_TYPES: Set<string> = (() => {
  const defs = JSON.parse(fs.readFileSync(path.join(repo, 'backend', 'shared', 'uidl', 'wire-schema.json'), 'utf8')).$defs;
  return new Set((defs.ComponentMetadataDto.oneOf as { $ref: string }[]).map((r) => defs[r.$ref.split('/').pop()!].properties.type.const as string));
})();

/**
 * Types a page shows only on demand (an overlay opened by a trigger, a toast) or that ARE the page
 * (the shell): the page paints their trigger or the screen around them, not them.
 */
const NOT_PAINTED_ON_LOAD = new Set(['App', 'Dialog', 'ConfirmDialog', 'Notification', 'Popover', 'Tooltip']);

/**
 * The component a gallery page is about, when its name is a wire type (`badge` → Badge,
 * `accordion-layout` → AccordionLayout): every renderer must paint it with `data-mateu-type` — the
 * renderer-neutral hook tests and recordings find a component by. Undefined for the page templates
 * and the pages named after a concept rather than a type.
 */
export function subjectTypeOf(route: string, renderer?: RendererId): string | undefined {
  const type = route.split('-').map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join('');
  if (renderer && HOOK_GAPS[renderer]?.[type]) return undefined;
  return WIRE_TYPES.has(type) && !NOT_PAINTED_ON_LOAD.has(type) ? type : undefined;
}

/**
 * Known gaps of the data-mateu-type hook, per renderer, with the reason (documented exemptions, not
 * hidden bugs: each is a follow-up). Redwood stamps what its content projection makes; these are
 * drawn elsewhere or folded into their parent.
 */
export const HOOK_GAPS: Partial<Record<RendererId, Record<string, string>>> = {
  redwood: {
    Form: 'the page itself: drawn by the VB page template, not by the content projection',
    MasterDetailLayout: 'a page-level layout drawn by the VB page template',
    BoardLayout: 'folded: its rows are laid out in the page grid, no element of its own',
    Container: 'folded into its parent box',
    FullWidth: 'folded: what it holds is spread into the row',
    MicroFrontend: 'an island painted by withSubresources, outside the projection binding',
    Button: 'a page with fields is drawn by the VB form template, which does not stamp yet',
    FormLayout: 'drawn by the VB form template, which does not stamp yet',
    VirtualList: 'drawn by the VB list template, which does not stamp yet',
  },
};

/** `matrix-<renderer>@<backend>` → the renderer adapter and the backend name. */
export function targetOf(testInfo: TestInfo): { renderer: Renderer; backend: string } {
  const m = /^matrix-([a-z0-9]+)@([a-z0-9-]+)$/.exec(testInfo.project.name);
  const id = (m?.[1] ?? 'vaadin') as RendererId;
  return { renderer: RENDERERS[id] ?? RENDERERS.vaadin, backend: m?.[2] ?? 'mvc' };
}

export interface View { id: string; theme: 'light' | 'dark'; width: number; height: number; deep: boolean }
/**
 * The views a page is seen in. `fast` (pull requests): desktop + phone, light. `full` (nightly):
 * + dark desktop and phone, a tablet, and 320 px (WCAG reflow = 1280 px at 400 % zoom). `deep`
 * views also run the keyboard walk, text spacing and reduced motion.
 */
export function views(renderer: Renderer): View[] {
  const full = process.env.MATRIX_VIEWS === 'full';
  const all: View[] = [
    { id: 'light-1440', theme: 'light', width: 1440, height: 900, deep: true },
    { id: 'light-390', theme: 'light', width: 390, height: 844, deep: false },
    ...(full ? [
      { id: 'dark-1440', theme: 'dark', width: 1440, height: 900, deep: false } as View,
      { id: 'dark-390', theme: 'dark', width: 390, height: 844, deep: false } as View,
      { id: 'light-768', theme: 'light', width: 768, height: 1024, deep: false } as View,
      { id: 'light-320', theme: 'light', width: 320, height: 640, deep: false } as View,
    ] : []),
  ];
  return all.filter((v) => renderer.themes.includes(v.theme));
}

export const keyOf = (route: string, view: string, f: Finding) => `${route}|${view}|${f.check}|${f.rule}`;
export const UNSTABLE = 'unstable: ';
export const writing = () => process.env.MATRIX_BASELINE_WRITE === 'true';

export function loadBaseline(renderer: string): Record<string, string> {
  const file = path.join(__dirname, 'baseline', `${renderer}.json`);
  return fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : {};
}

export const resultsDir = path.join(__dirname, '..', '..', 'matrix-results');

/** One page's results on one target: what the HTML report and the baseline merge read. */
export function record(target: { renderer: Renderer; backend: string }, route: string, data: object) {
  const dir = path.join(resultsDir, 'pages', `${target.renderer.id}@${target.backend}`);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, `${route}.json`), JSON.stringify(data, null, 1));
}

export function shotPath(target: { renderer: Renderer; backend: string }, route: string, view: string) {
  const dir = path.join(resultsDir, 'shots', target.renderer.id, target.backend);
  fs.mkdirSync(dir, { recursive: true });
  return path.join(dir, `${route}__${view}.png`);
}
