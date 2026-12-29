# Untrusted definitions

A screen an AGENT authored (the chat's `render-screen`, a live `AgentPush` of kind `render`) is
untrusted: an LLM can be steered by the data it reads. Every shell renders it through `__preview__`
with `_untrusted: true`, and what comes back must hold nothing that can run script in the user's tab,
and nothing that loads by itself from elsewhere: an inline REST source keeps only its catalogue
`ref` (fetched by GET), the answer's own `restSources` go, an image loads only from this server or
a `data:` url, and a style that could fetch (`url(`, `image-set(`, a CSS escape…) is blanked.

`cases.json` pins the rules on wire JSON (`input` → `expected`). Five implementations run it:

| Implementation | Code | Test |
|---|---|---|
| Java (reference) | `core/.../runaction/UntrustedDefinition.java` | `UntrustedPreviewSyncTest` |
| .NET | `Mateu.Core/UntrustedDefinition.cs` | `UntrustedPreviewTests` |
| Python | `mateu_ui/core/untrusted.py` | `test_untrusted_preview.py` |
| Web (libs/mateu) | `infra/ui/untrustedDefinition.ts` | `untrustedDefinition.test.ts` |
| Redwood | `poc/untrusted.mjs` | `test-security.mjs` |

The React renderers (Primer, SLDS, UI5) use the web's own function (`views/shell/MateuApp.tsx` registers it);
which screens go through it is `CredentialScope.mayRunCode` (`credentialScope.test.ts`).

The browsers apply the rules again on what they paint: a static bundle expands a JSON screen
locally, and an older backend ignores the flag. A case is added here first; an implementation that
disagrees is fixed, the case is not changed to match it.
