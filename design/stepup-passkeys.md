# Step-up with passkeys (WebAuthn) — design note

Status: **not built**. A later step after the 3.4 step-up verifiers (`totp` with enrolment,
`supervisor-totp`, `pin` / `supervisor-pin`, `oidc`). This note fixes the shape so the next step is
mostly implementation.

## Why

Passkeys are the strongest factor a browser offers: phishing-resistant (bound to the origin), no
shared secret on the server (only a public key), and a better UX than typing a code (Touch ID,
Windows Hello, a phone nearby). For step-up they answer "is the person at this keyboard the account
holder, right now?" with user verification (`userVerification: "required"`).

## Where it fits

It is one more `StepUpProvider`, method `passkey`, with a new `StepUpInput.webauthn`. Nothing in
`@StepUp`, the challenge/proof tokens or the gate changes:

1. The gate issues the step-up challenge as today. For `webauthn` the `StepUpChallengeDto` carries
   `publicKey`: the `PublicKeyCredentialRequestOptions` (base64url fields) — `challenge` =
   SHA-256 of the step-up challenge token (so the assertion is bound to THIS caller / view / action
   / payload without new state), `rpId`, `allowCredentials` (the caller's credential ids),
   `userVerification: "required"`, `timeout`.
2. The renderer calls `navigator.credentials.get({ publicKey })` and sends the assertion
   (`id`, `clientDataJSON`, `authenticatorData`, `signature`, `userHandle`, base64url, as JSON) as
   `response` to `_step-up-verify` — exactly like a typed code.
3. The provider verifies: `clientDataJSON.type == "webauthn.get"`, `challenge` matches, `origin` is
   the app's (`mateu.self-base-url` / configured origins), `rpIdHash`, flags UP **and UV**, the
   signature over `authenticatorData || SHA-256(clientDataJSON)` with the stored public key (ES256,
   RS256, EdDSA), and the signature counter (refuse a counter that went backwards and is not 0 —
   cloned authenticator).

**Enrolment** mirrors TOTP: when the caller has no credential, the challenge carries
`PublicKeyCredentialCreationOptions` instead (`enrolment.webauthn`), the renderer calls
`navigator.credentials.create`, and the attestation (`none` is enough for step-up) is verified and
stored. Same trust-on-first-use caveat and the same `enrol-on-first-use` switch.

## Storage

The credential (id, public key COSE, sign count, transports, created / last used) goes into the
same `StepUpSecretRepository` under `webauthn:<user>:<credentialId>` (encrypted like everything
else, although a public key is not secret — one store, one key, one backup story). A user may have
several passkeys; listing / revoking them is an app page that needs an `StepUpCredentials` read API
(later).

## Supervisor override

Passkeys are bound to the person's own device, so an override with a passkey means the supervisor
uses **their** authenticator at the clerk's screen: possible with a roaming key (a YubiKey plugged
in) or a phone over hybrid transport (caBLE: the QR + Bluetooth flow). `supervisor-passkey` would
ask for the approver's id, put THEIR `allowCredentials` in the options and verify against their
public key; `userHandle` must map to that id. Discoverable credentials make the id optional (the
`userHandle` says who), but Mateu should still show who approved before the action runs.

## Renderers

Web renderers: one helper per renderer around `navigator.credentials` (base64url ⇄ ArrayBuffer),
a "Use your passkey" button (WebAuthn needs a user gesture in Safari) and the error mapping
(`NotAllowedError` = cancelled / timed out → stay in the dialog). React Native: needs a platform
passkey module (Android Credential Manager, iOS `ASAuthorizationController`) — not available
without a new dependency; refuse with the same "needs a browser" message as `oidc` until then.

## Server libraries

Java: verifying COSE keys and attestation by hand is error-prone; use `com.webauthn4j` or Yubico's
`java-webauthn-server` (a new dependency of core — or a separate `mateu-stepup-webauthn` module so
apps opt in). .NET: `Fido2NetLib`. Python: `webauthn` (py_webauthn). TypeScript server: still has
no step-up at all.

## Open questions

- Separate module vs core dependency (leaning: separate module, auto-registered when present).
- Whether `oidc` with an IdP that already does passkeys (Keycloak's WebAuthn authenticator at
  `acr` level 2) is enough for most apps — it may make `passkey` a lower priority.
- Conformance: like the rest of step-up, no cross-backend conformance case (signed, per-run data).
