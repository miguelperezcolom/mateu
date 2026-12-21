#!/usr/bin/env node
// The rules of the mateu-ux-review skill are a copy of the ones in the docs page: same ids, same
// sentences, without the sources. The page is where they are edited.
//
//   node scripts/sync-ux-rules.mjs           writes the skill's reference/rules.md
//   node scripts/sync-ux-rules.mjs --check   fails if it is not up to date
import { readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const page = fileURLToPath(new URL('../doc/src/content/docs/ux-patterns/ux-rules.md', import.meta.url))
const copy = fileURLToPath(
  new URL('../ai/claude-plugin/mateu/skills/mateu-ux-review/reference/rules.md', import.meta.url),
)

/** `[text][ref]` and `[text](url)` → `text`: the copy has no links, the page has them. */
const plain = (cell) => cell.replace(/\[([^\]]+)\](\[[^\]]*\]|\([^)]*\))/g, '$1')

export const rulesFrom = (markdown) => {
  const out = []
  let heading
  let opened = false
  for (const line of markdown.split('\n')) {
    if (line.startsWith('## ')) {
      heading = line
      opened = false
    }
    if (!/^\| [A-Z0-9]+-\d\d \|/.test(line)) continue
    const cells = line.split('|').slice(1, -1).map((c) => c.trim())
    const whole = cells[0].startsWith('SCR-') // the whole screen: id, rule, good, bad, links
    if (!opened) {
      out.push('', heading, '', whole ? '| Id | Is this true of the screen? | Good | Bad |' : '| Id | Is this true? |',
        whole ? '|---|---|---|---|' : '|---|---|')
      opened = true
    }
    out.push(`| ${cells.slice(0, whole ? 4 : 2).map(plain).join(' | ')} |`)
  }
  return `# The rules

<!-- Generated from doc/src/content/docs/ux-patterns/ux-rules.md by scripts/sync-ux-rules.mjs. Edit that page. -->

**Yes** means the screen passes. Cite the id in the finding. The source of each rule, how it is
checked and which manual wins are in \`https://mateu.io/ux-patterns/ux-rules/\`.

Look at the whole screen first (\`SCR\`), then go layer by layer, with a verdict for each: information
architecture (\`IA\`), UX (the groups about parts and tasks) and graphic design (\`GD\`).
${out.join('\n')}
`
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const expected = rulesFrom(readFileSync(page, 'utf8'))
  if (process.argv.includes('--check')) {
    if (readFileSync(copy, 'utf8') !== expected) {
      console.error('The UX rules of the skill are not the ones in the docs. Run: node scripts/sync-ux-rules.mjs')
      process.exit(1)
    }
    console.log('The UX rules of the skill are up to date.')
  } else {
    writeFileSync(copy, expected)
    console.log(`Wrote ${copy}`)
  }
}
