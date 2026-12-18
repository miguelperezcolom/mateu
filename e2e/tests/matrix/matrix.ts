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
