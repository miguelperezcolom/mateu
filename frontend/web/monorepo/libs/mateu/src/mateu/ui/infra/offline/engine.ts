/**
 * The pure offline engine (protocol.md §4) — everything below the device layer (storage, session,
 * texts). The device-layer modules of this folder import it from here, never from `index.ts` (which
 * re-exports them too: importing it would be a cycle).
 */
export * from './uuidv7.ts'
export * from './offlineSearch.ts'
export * from './merge.ts'
export * from './changeLog.ts'
export * from './offlineStore.ts'
export * from './syncEngine.ts'
export * from './wireTransport.ts'
export * from './offlineFiles.ts'
export * from './localChanges.ts'
export * from './localAnswers.ts'
export * from './conflicts.ts'
export * from './restSources.ts'
export type * from './types.ts'
