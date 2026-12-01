/// <reference types="node" />
/**
 * Tests' SQL engine for the web's SQL server (offline/web/sqlServer.ts): node's own SQLite, one
 * in-memory database per name that survives a close (as a file on OPFS does), with the storage
 * activate / deactivate calls recorded.
 */
import { DatabaseSync } from 'node:sqlite'
import type { SqlConnection, SqlEngine } from '../mateu/ui/infra/offline/web/sqlServer.ts'
import type { SqlValue } from '../mateu/ui/infra/offline/sqlDb.ts'

export interface NodeSqlEngine extends SqlEngine {
    readonly events: string[]
    failActivation?: boolean
}

export const nodeSqlEngine = (): NodeSqlEngine => {
    const files = new Map<string, DatabaseSync>()
    const events: string[] = []
    const engine: NodeSqlEngine = {
        events,
        async activate() {
            if (engine.failActivation) throw new Error('no OPFS here')
            events.push('activate')
        },
        deactivate() {
            events.push('deactivate')
        },
        open(name) {
            let db = files.get(name)
            if (!db) {
                db = new DatabaseSync(':memory:')
                files.set(name, db)
            }
            const file = db
            let depth = 0
            events.push(`open ${name}`)
            const connection: SqlConnection = {
                exec(sql) {
                    file.exec(sql)
                    if (/^\s*BEGIN/i.test(sql)) depth = 1
                    if (/^\s*(COMMIT|ROLLBACK)/i.test(sql)) depth = 0
                },
                run(sql, params) { file.prepare(sql).run(...(params as SqlValue[])) },
                all(sql, params) { return file.prepare(sql).all(...(params as SqlValue[])) as Record<string, SqlValue>[] },
                inTransaction: () => depth > 0,
                close() { events.push(`close ${name}`) },
            }
            return connection
        },
        remove(name) {
            files.delete(name)
            events.push(`remove ${name}`)
        },
    }
    return engine
}
