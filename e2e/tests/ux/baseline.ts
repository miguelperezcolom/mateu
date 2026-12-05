import fs from 'node:fs';
import path from 'node:path';
import type { Finding } from './checks';

/**
 * The ratchet of the cross-renderer UX suite: findings that exist today are listed per renderer
 * in baseline/<renderer>.json; a NEW finding fails the run, and a listed one that no longer occurs
 * fails too ("stale") so fixes are recorded. `UX_BASELINE_WRITE=true` writes what a run saw into
 * test-results/ux-findings/, and `node ux-baseline.mjs` (globalTeardown) merges it into the files.
 *
 * Identity of a finding: `<route>|<theme>|<width>|<check>|<rule>`. Coarse on purpose: counts and
 * selectors change with data; a new KIND of defect on a screen is what must not slip in.
 */
export type Baseline = Record<string, string>; // key → sample (for the human)

const dir = path.join(__dirname, 'baseline');

export function loadBaseline(renderer: string): Baseline {
  const file = path.join(dir, `${renderer}.json`);
  return fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : {};
}

export const keyOf = (route: string, theme: string, width: number, f: Finding) =>
  `${route}|${theme}|${width}|${f.check}|${f.rule}`;

/** Prefix of a baseline sample whose finding comes and goes with timing (tolerated either way). */
export const UNSTABLE = 'unstable: ';

export const writing = () => process.env.UX_BASELINE_WRITE === 'true';

/** Records what one test saw, for the merge step (only when writing). */
export function record(renderer: string, route: string, seen: Baseline, covered: string[]) {
  const out = path.join(__dirname, '..', '..', 'test-results', 'ux-findings', renderer);
  fs.mkdirSync(out, { recursive: true });
  const name = route.replace(/[^a-z0-9]+/gi, '_') || 'root';
  fs.writeFileSync(path.join(out, `${name}.json`), JSON.stringify({ seen, covered }, null, 1));
}
