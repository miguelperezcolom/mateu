/**
 * The offline engine shared with the web renderers (libs/mateu `infra/offline`, protocol.md §4):
 * change log, sync cycle, wire transport, local answers, conflicts. Portable by rule (its own
 * `portable.test.ts`): relative `.ts` imports, no runtime enums — Metro (metro.config.js watches the
 * folder) and `node --test` load it as it is. The platform pieces (SQLite store, triggers, the
 * failure classifier, the UI) live in src/offline.
 */
export * from '../../../../web/monorepo/libs/mateu/src/mateu/ui/infra/offline/index.ts';
// the hook every catalogue-source call goes through (protocol.md §7; core/restFetch.ts calls it)
export {
  interceptRestSource,
  registerRestSourceInterceptor,
  hasRestSourceInterceptor,
  type RestSourceCall,
  type RestSourceInterceptor,
} from '../../../../web/monorepo/libs/mateu/src/mateu/ui/infra/http/restInterceptor.ts';
