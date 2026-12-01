/**
 * The offline engine (design/offline/protocol.md §4): pure TypeScript, no storage, no DOM — shared by
 * the web renderers, React Native and (as the reference of a Kotlin port) the desktop. The web wires
 * it with `requestPolicy.classifyRequestFailure` as the `classify` port.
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
// the device layer (offline-sync.md §5, §7): one implementation for React Native and the web
export * from './digest.ts'
export * from './sqlDb.ts'
export * from './sqliteOfflineStore.ts'
export * from './databases.ts'
export * from './persistedMemoryStore.ts'
export * from './localFiles.ts'
export * from './offlineTexts.ts'
export * from './offlineSession.ts'
