/// <reference types="node" />
/**
 * Tests' SQL worker: the page's WorkerSql talking to a real sqlServer over node's SQLite, in
 * process (each message answered asynchronously, as a worker would).
 */
import { createSqlServer, type Locks, type SqlRequest } from '../mateu/ui/infra/offline/web/sqlServer.ts'
import type { WorkerLike } from '../mateu/ui/infra/offline/web/workerSql.ts'
import { nodeSqlEngine, type NodeSqlEngine } from './nodeSqlEngine.ts'

const freeLocks: Locks = { acquire: async () => () => undefined }

export const fakeSqlWorker = (engine: NodeSqlEngine = nodeSqlEngine()): WorkerLike & { engine: NodeSqlEngine, terminated: boolean } => {
    const server = createSqlServer({ engine, locks: freeLocks, idleMs: 0 })
    const listeners: ((event: { data: unknown }) => void)[] = []
    const worker = {
        engine,
        terminated: false,
        postMessage(message: unknown) {
            void server.handle(message as SqlRequest).then((answer) => {
                for (const l of listeners) l({ data: answer })
            })
        },
        addEventListener(_type: 'message', listener: (event: { data: unknown }) => void) {
            listeners.push(listener)
        },
        terminate() { worker.terminated = true },
    }
    return worker
}
