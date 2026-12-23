/// <reference types="node" />
import { spawnSync } from 'node:child_process'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

/**
 * The offline engine is shared with React Native (Metro) and loaded by `node --test` there: every
 * runtime import must be relative with its `.ts` extension (aliases only in `import type`), and the
 * files must load under plain type stripping (no parameter properties, no runtime enums). This
 * loads each module the way those platforms do.
 */
const dir = __dirname
const modules = readdirSync(dir).filter((f) => f.endsWith('.ts') && !f.endsWith('.test.ts'))
// One Node process per module, one after another: ~2 s on an idle machine, 12 s on a loaded CI runner.
const SPAWN_ALL_MS = 60_000

describe('offline engine is portable', () => {
    it('imports relatively, aliases only as types', () => {
        const offending: string[] = []
        for (const f of modules) {
            readFileSync(join(dir, f), 'utf8').split('\n').forEach((line, i) => {
                const m = /^import\s+(type\s+)?.*from\s+'([^']+)'/.exec(line)
                if (!m) return
                const [, isType, from] = m
                if (!isType && (!from.startsWith('.') || !from.endsWith('.ts'))) offending.push(`${f}:${i + 1} ${line}`)
            })
        }
        expect(offending).toEqual([])
    })

    it('every module loads under type stripping', () => {
        for (const f of modules) {
            const run = spawnSync(process.execPath, ['--no-warnings', '--experimental-strip-types', '--input-type=module', '-e', `await import(${JSON.stringify(join(dir, f))})`], { encoding: 'utf8' })
            expect(run.status, `${f}: ${run.stderr}`).toBe(0)
        }
    }, SPAWN_ALL_MS)
})
