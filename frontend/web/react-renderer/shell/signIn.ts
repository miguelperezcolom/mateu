/**
 * The web's BUILT-IN sign-in (the page's `<meta name="mateu-auth">`, served by the backend from its
 * sign-in providers) on this renderer: the very same flows as the Vaadin renderer — libs/mateu
 * infra/auth (OIDC code + PKCE, redirect providers, the token cookie authToken.ts keeps) — handed
 * to the React Native core as its TokenProvider, so every Mateu call carries the Bearer token and a
 * 401 is answered by a refresh, then a new sign-in. Only the chooser is the renderer's (its vite
 * config aliases libs/mateu's `./mateu-sign-in.ts` Lit chooser to its own — Primer's SignInChooser.tsx).
 *
 * Mateu still authenticates nobody: the page names the providers, the IdP signs the user in and the
 * backend's framework verifies the token. A page without the meta pays one querySelector: the flows
 * are a chunk of their own (signInBridge.ts).
 */

import { completeStepUpPopupCallback } from '@infra/http/stepUp.ts'

let bridge: typeof import('@mr/shell/signInBridge') | undefined

/**
 * Resolves whether the app may load now (false while the user is sent to a provider or picks one,
 * and in a step-up popup coming back from the identity provider — see below).
 */
export async function signInFirst(baseUrl: string): Promise<boolean> {
  // Every React renderer's boot runs this before its first render: the one place to spot a step-up
  // popup back from the IdP (input `redirect`, ?state=msu.…). It hands the answer to the dialog in
  // the opener and closes; the app is not booted there — and the built-in sign-in below must not
  // take that callback for its own.
  if (completeStepUpPopupCallback(window)) return false
  if (!document.querySelector('meta[name="mateu-auth"]')) return true
  try {
    bridge = await import('@mr/shell/signInBridge')
    return await bridge.start(baseUrl)
  } catch (error) {
    console.warn('mateu: the built-in sign-in failed to start; loading the app without it', error)
    return true
  }
}

/** Whether the built-in sign-in holds a session (then "Sign out" applies). */
export const builtInSignOutAvailable = (): boolean => !!bridge && bridge.signOutAvailable()

/** Signs out of the built-in sign-in (tokens dropped, then the IdP's or the framework's logout). */
export const signOutOfBuiltIn = async (): Promise<void> => { await bridge?.builtInSignOut() }
