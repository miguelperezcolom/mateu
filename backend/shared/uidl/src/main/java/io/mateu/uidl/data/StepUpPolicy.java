package io.mateu.uidl.data;

import io.mateu.uidl.annotations.Experimental;

/**
 * Step-up authentication declared as DATA — the {@code stepUp:} of a {@code sources.yaml} entry
 * (and of an OpenAPI operation's {@code x-mateu-step-up}): every call the server makes for that
 * source waits for the user to confirm who they are, exactly like a {@code @StepUp} action. A
 * source declaring it is always proxied — a call the browser makes itself could not be held.
 *
 * @param maxAge ISO-8601 duration the proof stays valid after the user confirmed; blank = PT5M
 * @param method the provider's method (totp, password…); blank = the app's only provider
 */
@Experimental("Step-up authentication (3.0)")
public record StepUpPolicy(String maxAge, String method) {

  public StepUpPolicy {
    maxAge = maxAge == null || maxAge.isBlank() ? "PT5M" : maxAge.trim();
    method = method == null ? "" : method.trim();
  }
}
