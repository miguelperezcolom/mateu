// Paths given on the command line of the matrix scripts must stay inside the repository or the
// directory the script runs from: a typo (or a generated argument) never reads or deletes elsewhere.
import { resolve, relative, isAbsolute, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const repo = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const inside = (root, p) => { const r = relative(root, p); return r === '' || (!r.startsWith('..') && !isAbsolute(r)); };

/** The resolved path, if it is inside the repository or the working directory; otherwise exit. */
export function safePath(p, what) {
  if (p == null) return p;
  const abs = resolve(p);
  if (inside(repo, abs) || inside(process.cwd(), abs)) return abs;
  console.error(`✗ ${what}: ${p} is outside the repository and the working directory`);
  process.exit(2);
}
