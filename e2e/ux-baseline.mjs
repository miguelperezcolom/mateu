/**
 * globalTeardown of the Playwright run: with UX_BASELINE_WRITE=true, merges what the cross-renderer
 * UX suite saw (test-results/ux-findings/<renderer>/*.json) into e2e/tests/ux/baseline/<renderer>.json.
 * Entries of screens/views the run covered are REPLACED; the rest are kept (a partial run does not
 * wipe the baseline). Sorted keys, so the diff in a PR reads.
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const here = path.dirname(fileURLToPath(import.meta.url))

export default async function writeUxBaseline(findingsDir) {
  if (process.env.UX_BASELINE_WRITE !== 'true' && typeof findingsDir !== 'string') return
  const runs = typeof findingsDir === 'string' ? path.resolve(findingsDir) : path.join(here, 'test-results', 'ux-findings')
  if (!fs.existsSync(runs)) return
  for (const renderer of fs.readdirSync(runs)) {
    const file = path.join(here, 'tests', 'ux', 'baseline', `${renderer}.json`)
    const current = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : {}
    for (const f of fs.readdirSync(path.join(runs, renderer))) {
      const { seen, covered } = JSON.parse(fs.readFileSync(path.join(runs, renderer, f), 'utf8'))
      for (const k of Object.keys(current)) if (covered.some((c) => k.startsWith(c))) delete current[k]
      Object.assign(current, seen)
    }
    const sorted = Object.fromEntries(Object.keys(current).sort().map((k) => [k, current[k]]))
    fs.writeFileSync(file, JSON.stringify(sorted, null, 1) + '\n')
    console.log(`ux baseline ${renderer}: ${Object.keys(sorted).length} known findings`)
  }
}

// `node ux-baseline.mjs <dir>` merges a downloaded CI artifact's ux-findings into the baselines
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url) && process.argv[2]) {
  await writeUxBaseline(process.argv[2])
}
