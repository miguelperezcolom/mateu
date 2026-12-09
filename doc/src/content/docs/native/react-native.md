---
title: "React Native renderer (iOS & Android)"
description: "Run any Mateu backend as a native mobile app: pointing it at a backend, the app registry, sign-in against a secured backend, and store builds."
---

The React Native renderer (`frontend/app/react-native`, Expo SDK 57 / React Native 0.86, TypeScript)
turns any Mateu backend into a **native iOS and Android app**. It speaks the same
`POST /mateu/v3/sync/{route}` wire as the web renderers, so the backend needs no changes — one
server serves web, desktop and mobile at once. It is a **fully supported** renderer: every
component type of the wire has a native rendering (see the
[coverage table](/reference/parity/#react-native-component-coverage)), and CI fails the build if a
new wire type arrives without one.

For the architecture and the other native renderer see [Desktop & Mobile](/native/).

## 1. Point it at a backend

Three ways, from quickest to production:

| Situation | How the app finds its backend |
|---|---|
| Local development (`npm run web`, Expo Go, emulator) | `http://<dev host>:8594` — the host is the Expo dev server's (`hostUri`, so a phone on your Wi-Fi reaches your laptop), the port is `EXPO_PUBLIC_MATEU_BACKEND_PORT` (default **8594**, `demo/demo-front-office`) |
| Any build pointing at a fixed backend | `EXPO_PUBLIC_MATEU_REGISTRY_URL` + `EXPO_PUBLIC_MATEU_APP_ID` → the [app registry](#2-the-app-registry) |
| Store installables | the same two values, set in the EAS environment of the build profile (see [store builds](#4-store-builds)) |

A store installable is one of two **build variants** (`MATEU_VARIANT`): `hub`, the generic Mateu app
whose users add UIs themselves, or `fixed`, bound to one UI — a base URL (`MATEU_FIXED_URL`) or the
registry pair above — with no hub and none of its links. See
[Hub or fixed](/deploy/mobile-app-stores/#hub-or-fixed-mateu_variant).

```bash
cd frontend/app/react-native
npm ci
EXPO_PUBLIC_MATEU_BACKEND_PORT=8595 npm run web     # demo-admin-panel on :8595, in a browser
npm start                                           # QR code for Expo Go on a real phone
```

`EXPO_PUBLIC_MATEU_ROUTE=/some/route` boots straight into a route instead of the home screen; in
the browser build, `?route=/some/route` on the page URL does the same without a rebuild.

**In a browser (`npm run web`) the backend must allow the Expo origin.** The page is served from
another origin than the backend, and Mateu's CORS is off by default — without this the app stops
at *"Can't reach the server"* and the browser console shows a CORS error:

```bash
java -jar target/demo-admin-panel-0.0.1-SNAPSHOT.jar --mateu.cors.allowed-origins=http://localhost:8081
```

Expo Go, simulators and installables are not browsers: they need no CORS setting.

**Live reload.** Against a backend in development mode (`mateu.dev=true` — what the IDE's *Run Mateu
App (Live)* starts), the app reads `devEvents` from the backend's manifest and follows
`/mateu/dev/events` while the UI is open: a YAML edit under `specs/ui`, the reload the IDE fires after a
HotSwap, or a restarted backend re-renders the screen on display without restarting the app (values
typed and not saved are lost). A production backend names no event stream, so nothing is opened.
Details: [Live reload](/java-user-manual/build/live-reload/#on-the-desktop-and-the-phone).

### Working offline

The app can keep working with no signal on the screens an app declares offline: the datasets of its
[offline manifest](/native/offline-operation/) are downloaded to an encrypted on-device database,
listings, search, record pages, create, edit and delete are answered on the device, and the changes
are synced when the connection is back (conflicts included). Writes of other screens can still be
queued with [`offline = QUEUE`](/native/offline-forms/). Both are experimental; a walkthrough on the
demo is [here](/native/offline-walkthrough/).

## 2. The app registry

An installable carries only a **registry URL** and an **app id**. At boot it fetches
`{registryUrl}/{appId}.json` (or the URL with `{appId}` substituted) and gets everything else, so
retargeting a backend, changing launch parameters, forcing an upgrade or switching the identity
provider is a registry edit — not a store release:

```json
{
  "appId": "front-office",
  "baseUrl": "https://apps.example.com/front-office",
  "parameters": { "tenantId": "1111" },
  "requiredRendererVersion": "1.0.0",
  "storeUrl": { "android": "https://play.google.com/…", "ios": "https://apps.apple.com/…" },
  "auth": {
    "type": "oidc",
    "issuer": "https://login.example.com/realms/acme",
    "clientId": "mateu-mobile",
    "scopes": ["openid", "profile", "email", "offline_access"]
  }
}
```

- `parameters` are seeded into the `appState` of every request.
- `requiredRendererVersion` gates the boot of a registry-bound build: an older installable shows
  **Update required**, tries an over-the-air update (EAS Update) and falls back to `storeUrl`.
  The hub (and a fixed build bound to a URL) checks the UI itself instead: its manifest's
  `wireVersion` / `mateuVersion` against the app, when a UI is added, opened and refreshed in the
  background — see [the compatibility check](/ux-patterns/mobile-app/). A refresh that finds the UI
  now needs a newer app never closes the screen on display: it says so above it, and the next open
  asks for the update.
- `auth` turns sign-in on — next section.

## 3. Signing in to a secured backend

A secured Mateu backend resolves identity (`@EyesOnly`, `@ReadOnlyUnless`, `@DisabledUnless`,
`HttpRequest` roles) from a JWT sent as `Authorization: Bearer <token>`. The native renderer sends
it on **every** Mateu request (and on the AI chat), from a pluggable **token provider**:

- **Built-in OIDC** — declare `auth` in the registry entry (or, in dev,
  `EXPO_PUBLIC_MATEU_OIDC_ISSUER` / `_CLIENT_ID` / `_SCOPES` / `_AUDIENCE`). The app runs the
  Authorization Code flow with **PKCE** in the system browser (`expo-auth-session`), keeps the
  tokens in the **keychain / keystore** (`expo-secure-store`; `localStorage` on web), refreshes the
  access token before it expires, and shows a **Sign in** screen before the first screen
  (`"loginOnStart": false` signs in only when a request comes back 401). **Sign out** is at the
  bottom of the drawer, and on the hub's top bar for a UI whose shell has no drawer (bottom tabs, no
  menu). Works with any standards-compliant provider (Keycloak,
  Entra ID, Auth0 — add `"audience"` —, Okta, Cognito…): it only needs the issuer's discovery
  document.
- **Several sign-in providers** — a UI that declares a list (`auth.providers` in the manifest or the
  registry entry; see [Sign-in providers](/deploy/sign-in/)) is offered as it says: the `oidc`
  providers whose `platforms` include `mobile`, in the UI's order. One goes straight to it; several
  show a **Sign in to &lt;UI&gt;** screen (Material, English or Spanish by the device language) with one
  *Continue with …* button each — the provider used last first, marked "Last used" — whose mark is the
  provider's initial or a key, never a brand's artwork. A `redirect` provider is not offered: its login
  ends in a browser cookie the app never sees. A server older than the list (only `auth.issuer` /
  `clientId`) is provider `default`, exactly as before. One provider is signed in per UI at a time —
  its tokens carry its issuer and client, so another provider never reads them — and **Sign out**
  ends that provider's session. Each provider is its own client at its IdP and registers the same
  redirect URIs (below). Which providers the app offers for a given `auth` block is pinned by
  `conformance/client/sign-in-flow-native.json`, shared with the desktop app.
- **Your own login** — register any provider: `setTokenProvider({ getToken, refresh, login, logout })`
  from `src/core/auth.ts`.

Register these redirect URIs as allowed for the client at the identity provider:
`mateu://auth` (iOS/Android — the app's scheme is `mateu`) and `<web origin>/auth` (expo web).

**One client for the phone and the desktop app.** In Keycloak (Clients ▸ Create client), the same
public client serves both Mateu apps:

| Keycloak setting | Value | Why |
|---|---|---|
| Client authentication | **Off** (public client) | an installed app cannot keep a secret |
| Standard flow | **On** | the phone's Authorization Code flow |
| OAuth 2.0 Device Authorization Grant | **On** | the [desktop app](/native/desktop-app/#signing-in) signs in with the device flow (without it, it uses a loopback redirect: add `http://127.0.0.1/*` below) |
| Direct access grants | Off | not used |
| Valid redirect URIs | `mateu://auth` (+ `http://localhost:8081/*` for expo web in development) | where the phone comes back |
| Web origins | `+` | expo web (development) |
| Advanced ▸ Proof Key for Code Exchange Code Challenge Method | **S256** | both apps send a PKCE challenge — the desktop's device request too |

The UI's manifest names the providers — the UI's [sign-in providers](/deploy/sign-in/)
(`mateu.auth.providers`, offered on the phone when their `platforms` include `mobile`), or the
single one of before (`mateu.mobile.oidc.issuer` / `client-id`, or the `MATEU_MOBILE_OIDC_*`
environment variables). Keycloak is one example; the sign-in page has the recipes for Entra ID,
Okta, Auth0, Cognito, Zitadel and others. The issuer must be `https` — plain `http` is accepted
only by development builds, for a provider on your own machine. Validating the token the apps send
is the host application's job (a Spring/Quarkus/… resource server, or your FastAPI/ASP.NET auth):
Mateu takes the roles from what the framework authenticated.

**Session expiry** follows the web renderers' contract: a **401** gives the app one chance to
re-authenticate — an explicit `onSessionExpired(handler)` (`src/core/sessionGuard.ts`) wins;
otherwise the provider refreshes silently, then prompts — and the original request is retried
**once**, so a half-filled form survives. Concurrent 401s share a single re-authentication.

Every installation also sends its own `X-Session-Id` (a random UUID created on first launch and
kept in secure storage), so two devices never share a server-side session.

## 4. Store builds

Builds go through [EAS](https://docs.expo.dev/build/introduction/) (`npx eas-cli login` once).
`eas.json` has three profiles; each maps to an **EAS environment** and an **EAS Update channel**
of the same name:

| Profile | Use | Network | App id |
|---|---|---|---|
| `development` | internal APK against a LAN backend | cleartext `http` allowed (Android `usesCleartextTraffic`, iOS local networking) | `io.mateu.app.dev` |
| `preview` | internal APK / ad-hoc for QA | **https only** | `io.mateu.app` |
| `production` | Play Store `.aab` / App Store `.ipa` | **https only** | `io.mateu.app` |

```bash
# registry coordinates per environment — nothing environment-specific is committed
npx eas-cli env:create --environment preview --name EXPO_PUBLIC_MATEU_REGISTRY_URL --value https://registry.example.com
npx eas-cli env:create --environment preview --name EXPO_PUBLIC_MATEU_APP_ID --value front-office

npm run build:apk          # preview APK
npm run build:android      # production .aab
npm run build:ios          # production .ipa
npm run submit:android     # Play Store, internal track
npm run submit:ios         # App Store Connect
```

**Store credentials are never in the repository.** Upload them once to EAS
(`npx eas-cli credentials`: the Play service-account JSON and the App Store Connect API key), or
provide them on the submitting machine (`EXPO_ASC_API_KEY_PATH`, `EXPO_ASC_KEY_ID`,
`EXPO_ASC_ISSUER_ID`). **Over-the-air updates** are published by the `ota` job of
`mobile.yml` when a release is PUBLISHED (with `EXPO_TOKEN` set) — never on a manual re-run of an
older tag, which would push old JS over the newer release, nor for a release that is not the newest
of its line (a backport); `npx eas-cli update --channel production` does the same by hand. The APK on
the GitHub releases listens to its own channel, `github`, which the job publishes to as well (with
`MATEU_DISTRIBUTION=github`, so the updated APK still updates from the releases page). `runtimeVersion` follows the app version, so an update only reaches binaries
it is compatible with — bump `expo.version` whenever a release changes native dependencies. The camera permission is the only
runtime permission requested on its own (for `@PhotoCapture`); the microphone is explicitly not. An
app with `@App(osNotifications = true)` also offers "Notify me on this device", which asks for the
notification permission only from that tap. Those notifications are local, so a suspended or closed
app posts none: see [what reaches the device](/ux-patterns/notification-inbox/#on-a-phone-what-reaches-the-device-while-the-app-is-away).

### Push notifications

A UI whose server sends pushes (`@App(osNotifications = true)` and a `PushSender`, or Mateu's Expo
sender — wire `AppDto.pushNotifications`) gets them on the phone: once the user allows
notifications, the app registers its **Expo push token** with that UI (`_push-register`) and
unregisters it on sign-out, when the UI is removed from the hub or when the permission is revoked
(`_push-unregister`). A tap opens that UI at the route the push names. The set-up (FCM and APNs
credentials, the token store, the .NET and Python options) is in
[Push notifications to phones](/deploy/push-notifications/).

## 5. Look and theming

The app is drawn with **Material Design 3** through [React Native Paper](https://callstack.github.io/react-native-paper/)
(MIT): top app bar, navigation drawer, filled / tonal / outlined / text buttons, outlined text
fields with the label in the outline, switches, checkboxes, segmented buttons for short tab
strips, cards, chips, dialogs, bottom sheets, snackbars and FABs. Icons come from
`@expo/vector-icons` (MIT, Material Community Icons). Everything is pure JavaScript, so it keeps
working in Expo Go.

- **Light or dark** follows the device. When the app declares `@App(themeToggle = true)`, the
  sun/moon button in the top bar switches the whole app for the session.
- **The primary colour** is the app's `@App(accentColor)` when it is a hex colour (`#0B6E4F`);
  without one, a neutral blue. The accent is adjusted until it reads: darkened in light mode until
  white text reaches WCAG AA on it, lightened in dark mode until it reads as text on the dark
  surface. Red stays reserved for errors and destructive actions.
- **Buttons** follow the wire's `buttonStyle`: `primary` → filled, `secondary` → tonal,
  `tertiary` → text, anything else → outlined; a `color: "error"` action (Delete) is painted in
  the error colour.
- **Listings** on a phone are Material list items: the first column is the headline, the other
  columns the supporting text, and a **status column (`@Status`, `GridColumn.tones`) is a chip
  coloured by its tone**; a true boolean column shows as a chip with its label. Rows use Material's
  three-line density (88dp).
- **The create action** of a CRUD listing (its `New` button) is an **extended FAB** ("+ New") at the
  bottom right, above the pagination bar and above the app's assistant FAB; the listing's other
  toolbar actions (bulk actions, Delete) stay in the action row.
- **Phones (window narrower than 600dp)**: every form section lays out in **one column**, whatever
  its `@Section(columns = …)` or `@FormLayout(columns = …)` says — two fields side by side are too
  narrow for their values. Tablets keep the declared columns. A `@WizardProgress(RAIL)` wizard shows
  its step rail **above** the form, collapsed to one line ("Step 2 of 4 · Account type") with a
  linear progress bar, instead of beside it.

The tokens live in `src/theme.ts` (both schemes, contrast-checked by `theme.test.ts`); the Paper
theme is built from them in `src/ui/MateuTheme.tsx`, and the shared Material primitives (button,
status chip, checkbox, outlined field and picker trigger) are in `src/ui/controls.tsx`. A host app
that needs another brand changes the tokens there.

### Touch and keyboard

- **Dragging.** A long press lifts a kanban card, or a `@DragRows` listing row (the whole selection
  when the row is selected) and carries it to a `DropZone`: the zones of its type light up and the
  one under the finger fills in. A long press let go without moving opens the **Move to…** picker,
  which is also how a screen reader moves rows.
- **Editors.** `Workflow` and `FormEditor` are editable, like on the web: settings, add / edit /
  delete steps or fields (fields also duplicate and move up or down), each one's properties in a
  dialog. **Export** shares the definition's JSON. A `Bpmn` diagram is read only, as on the web.
- **Hardware keyboard.** In the web build, `@Action(shortcut)`, `@Tab(shortcut)`,
  `@AppShortcut(key)` and an `ActionPanel`'s shortcut work as on the web (a screen's key wins over
  the app's; a bare letter does nothing while you type in a field). On iOS and Android an attached
  keyboard does not trigger them: React Native gives an Expo app no key events
  ([known issue](/reference/known-issues/#keyboard-shortcuts-on-phones-and-tablets-and-a-camera-on-the-desktop)).

The phone layouts that differ from the web on purpose (a drawer as a bottom sheet, the `@Toc` as
chips…) are listed in [React Native: phone layouts](/reference/parity/#react-native-phone-layouts).
Writes made without connection can wait in a send queue and go out when the connection is back,
for the actions that declare it — see [Offline forms on the phone](/native/offline-forms/).

## 6. Compatibility

The app declares the oldest wire it supports (`MIN_WIRE_VERSION = "3.0"`,
`src/core/wireVersion.ts`). Every response carries `wireVersion`: a server speaking another major
version (or an older minor) gets a one-time **Version mismatch** warning instead of screens that
silently render wrong; a newer minor is fine (the wire is additive within a major).

## 7. Checks

```bash
npm test             # unit tests (node --test)
npm run typecheck    # tsc --noEmit
npm run parity       # every wire component type has a native renderer; parity.md in sync
node scripts/wire-fixture-server.mjs 18600   # a page of rarely-used component types, for eyeballing
```

Request and response bodies are logged to the console **only in development builds** (`__DEV__`).
