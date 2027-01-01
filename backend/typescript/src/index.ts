// @mateu-io/server — the Mateu server side for TypeScript/Node.
export * from "./uidl/meta.js";
export * from "./uidl/decorators.js";
export * from "./uidl/components.js";
export * from "./uidl/matrix.js";
export * from "./uidl/messages.js";
export * from "./uidl/app.js";
export * from "./uidl/crud.js";
export * from "./uidl/rowActions.js";
export * from "./uidl/wizard.js";
export * from "./uidl/archetypes.js";
export * from "./uidl/archetypePages.js";
export * from "./uidl/importWizard.js";
export { composesDashboard, composesWelcome, inferredPageType, pageInferenceEnabled } from "./core/pageInference.js";
export * from "./uidl/editableViews.js";
export * from "./uidl/routes.js";
export * from "./uidl/inbox.js";
export * from "./uidl/export.js";
export * from "./uidl/documents.js";
export * from "./uidl/savedViews.js";
export * from "./uidl/restSources.js";
export * from "./uidl/push.js";
export * from "./uidl/stepUp.js";
export { totpCode } from "./core/stepUp.js";
export * from "./uidl/liveNotifications.js";
export { ExpoPushSender } from "./core/push.js";
export { InMemorySavedViewStore } from "./core/savedViews.js";
export * from "./uidl/translations.js";
export * from "./uidl/progress.js";
export * from "./uidl/live.js";
export * from "./uidl/audit.js";
export * from "./uidl/uploads.js";
export * from "./uidl/presenceStore.js";
export { Uploads, UPLOAD_PATH, TICKET_HEADER, FILE_NAME_HEADER, formatSize, accepts as uploadAccepts, type FileUploadOptions } from "./core/uploads.js";
export { HEADER as IDEMPOTENCY_HEADER, BUSY_TITLE as IDEMPOTENCY_BUSY_TITLE, REUSED_TITLE as IDEMPOTENCY_REUSED_TITLE } from "./core/idempotency.js";
export { EtaEstimator, configureProgress, CANCEL_ACTION as PROGRESS_CANCEL_ACTION, TASKS_ACTION as PROGRESS_TASKS_ACTION, RESUME_ACTION as PROGRESS_RESUME_ACTION } from "./core/progress.js";
export * from "./uidl/suppliers.js";
export * from "./uidl/auditTrail.js";
export { SyncHandler, type ActionRequest, type Increment } from "./core/sync.js";
export { MateuRegistry, typeName } from "./core/registry.js";
export type { ComponentTreeSupplier } from "./core/mapper/view.js";
export type { RunActionRq, CallerIdentity } from "./core/request.js";
export { withRequest, currentRequest } from "./core/request.js";
export { errorIncrement, newCorrelationId } from "./core/errors.js";
export { WIRE_VERSION } from "./dtos/wire.js";
export type * as wire from "./dtos/wire.js";
export { MateuHttp, createMateu, isStreamedBody, LIVE_UPDATES, type MateuHttpOptions, type MateuHttpRequest, type MateuHttpResponse } from "./http/server.js";
export { createSyncHandler, type HandlerOptions } from "./core/handler.js";
export type { RestDataSource, RestSourceEntry, RestSourceProvenance, SourceOverride } from "./core/restSources.js";
// The agent-operability plane: the MCP endpoint's protocol, the authoring tools and live UI push.
export { handleJsonRpc, dispatchTool, projectIncrement, listRoutesFrom, mcpTools, TOOLS, PUSH_TOOLS, DEV_TOOLS, PROTOCOL_VERSION, type McpOptions, type PushTools, type SyncFn } from "./core/mcp.js";
export { UidlValidator, contextOf as validationContext, MAX_YAML_BYTES, type ValidationContext, type ValidationReport, type Issue as ValidationIssue } from "./core/authoring/validator.js";
export { listComponents, schemaOf } from "./core/authoring/schemas.js";
export { RESOURCES as AUTHORING_RESOURCES, resourceText as authoringResourceText, specsSchema } from "./core/authoring/resources.js";
export { validateUidl, PREVIEW_ACTION, VALIDATE_ACTION } from "./core/authoring/service.js";
export { neutralize, scriptCapable } from "./core/untrusted.js";
export { AgentSessions, AgentChannel, Caller as AgentCaller, callPushTool, type AgentSessionsOptions } from "./core/agentPush.js";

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
export { InMemoryBffSessionStore, type BffPendingLogin, type BffSession, type BffSessionStore } from "./core/bffAuth.js";
export { normalizePublicBase, publicBaseOf } from "./core/publicBase.js";
export { pwaEnabled, webManifest, webManifestJson } from "./http/pwa.js";
