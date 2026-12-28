// Replay the same read-only page load as the browser and keep each response for SDK-independent tests.
import { mkdirSync, writeFileSync } from 'node:fs'
import { checks } from '../scripts/response-tests.mjs'

const base = process.env.EXPLORER_URL || 'http://localhost:8640'
mkdirSync('target/wire', { recursive: true })
for (const { id, route, key, value } of checks()) {
  const response = await fetch(base + '/mateu/v3/sync' + route, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ route, consumedRoute: '', serverSideType: 'io.mateu.explorer.EntryPage',
      initiatorComponentId: 'ux', actionId: '', appState: {} }),
  })
  if (!response.ok) throw Error(route + ' returned ' + response.status)
  const reply = await response.json()
  writeFileSync('target/wire/' + id + '.json', JSON.stringify(reply))
  const matches = node => node && typeof node === 'object' &&
    (node[key] === value || Object.values(node).some(matches))
  if (!matches(reply.fragments)) {
    console.error('FAIL', route, key, value)
    process.exitCode = 1
  } else console.log('PASS', route)
}
