// @mateu/server — the Mateu server side for TypeScript/Node.
export * from "./uidl/meta.js";
export * from "./uidl/decorators.js";
export * from "./uidl/components.js";
export * from "./uidl/messages.js";
export * from "./uidl/app.js";
export * from "./uidl/crud.js";
export * from "./uidl/wizard.js";
export * from "./uidl/archetypes.js";
export * from "./uidl/editableViews.js";
export * from "./uidl/routes.js";
export { SyncHandler, type ActionRequest, type Increment } from "./core/sync.js";
export { MateuRegistry, typeName } from "./core/registry.js";
export type { ComponentTreeSupplier } from "./core/mapper/view.js";
export type { RunActionRq, CallerIdentity } from "./core/request.js";
export { withRequest, currentRequest } from "./core/request.js";
export { errorIncrement, newCorrelationId } from "./core/errors.js";
export { WIRE_VERSION } from "./dtos/wire.js";
export type * as wire from "./dtos/wire.js";
export { MateuHttp, createMateu, type MateuHttpOptions, type MateuHttpRequest, type MateuHttpResponse } from "./http/server.js";
export { createSyncHandler, type HandlerOptions } from "./core/handler.js";
export type { RestDataSource, RestSourceEntry, RestSourceProvenance, SourceOverride } from "./core/restSources.js";
// Micro frontends resolved in the server, content slots and the remote side's fragment cache (EXPERIMENTAL).
export * from "./uidl/remote.js";
export {
  MicroFrontendServerResolver,
  DefaultRemoteRegistry,
  RemoteIdentityStrategies,
  DefaultCorrelationIdProvider,
  InMemoryFragmentCacheStore,
  FetchMicroFrontendHttpClient,
  FragmentCacheKeys,
  ContentSlotKeyError,
  RemoteCallError,
  stampFragmentCache,
  withoutWindowCommands,
  microFrontendId,
  remotesFromSettings,
  settingsFrom as microFrontendSettings,
  CONTENT_SLOTS_ACTION,
  CORRELATION_HEADER,
  FRAGMENT_KEYS_HEADER,
  type MicroFrontendHttpClient,
  type MicroFrontendSettings,
  type ContentSlotDeclaration,
} from "./core/microfrontends.js";
export { mobileManifest, mobileManifestJson, releaseVersion, MANIFEST_PATH, type MobileAppOptions } from "./core/mobileManifest.js";
export { authBlock, signInMeta, type SignInProvider, type SignInSupplied } from "./core/signInProviders.js";
export { normalizePublicBase, publicBaseOf } from "./core/publicBase.js";
export { pwaEnabled, webManifest, webManifestJson } from "./http/pwa.js";
