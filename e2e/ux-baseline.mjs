/**
 * globalTeardown of the Playwright run: with UX_BASELINE_WRITE=true, merges what the cross-renderer
 * UX suite saw (test-results/ux-findings/<renderer>/*.json) into e2e/tests/ux/baseline/<renderer>.json.
 * Entries of screens/views the run covered are REPLACED; the rest are kept (a partial run does not
 * wipe the baseline). Sorted keys, so the diff in a PR reads.
 *
 * `node ux-baseline.mjs <dir>` merges a downloaded CI artifact's ux-findings instead — the baselines
 * are those of the Linux CI runners.
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const here = path.dirname(fileURLToPath(import.meta.url))

const readJson = (file, fallback) => (fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : fallback)

/** The baseline after one route's findings: what the run covered is replaced by what it saw. */
const UNSTABLE = 'unstable: '

/** The baseline after one route's findings: what the run covered is replaced by what it saw; an
 *  entry marked unstable (a finding that comes and goes with timing) is kept, mark included. */
function mergeRoute(baseline, { seen, covered }) {
  for (const key of Object.keys(baseline)) {
    if (covered.some((c) => key.startsWith(c)) && !baseline[key].startsWith(UNSTABLE)) delete baseline[key]
  }
  for (const [key, sample] of Object.entries(seen)) {
    if (!baseline[key]?.startsWith(UNSTABLE)) baseline[key] = sample
  }
  return baseline
}

function mergeRenderer(runs, renderer) {
  const file = path.join(here, 'tests', 'ux', 'baseline', `${renderer}.json`)
  const baseline = readJson(file, {})
  for (const f of fs.readdirSync(path.join(runs, renderer))) {
    mergeRoute(baseline, readJson(path.join(runs, renderer, f), { seen: {}, covered: [] }))
  }
  const keys = Object.keys(baseline).sort((a, b) => a.localeCompare(b, 'en'))
  fs.writeFileSync(file, JSON.stringify(Object.fromEntries(keys.map((k) => [k, baseline[k]])), null, 1) + '\n')
  console.log(`ux baseline ${renderer}: ${keys.length} known findings`)
}

export default async function writeUxBaseline(findingsDir) {
  const fromArtifact = typeof findingsDir === 'string'
  if (process.env.UX_BASELINE_WRITE !== 'true' && !fromArtifact) return
  const runs = fromArtifact ? path.resolve(findingsDir) : path.join(here, 'test-results', 'ux-findings')
  if (!fs.existsSync(runs)) return
  for (const renderer of fs.readdirSync(runs)) mergeRenderer(runs, renderer)
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url) && process.argv[2]) {
  await writeUxBaseline(process.argv[2])
}
