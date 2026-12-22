package io.mateu.dtos;

/**
 * What a {@code StepUpRequired} command carries: the action did not run, and runs once the request
 * is repeated with a proof. The renderer asks the user ({@code input} picks the field, {@code
 * prompt} the text), sends {@code challenge} and the answer to {@code _step-up-verify}, and repeats
 * the original request with the proof it gets back in the {@code X-Mateu-Step-Up} header.
 *
 * @param challenge opaque, signed by the server, bound to the caller, the view, the action and the
 *     payload; expires in a few minutes
 * @param method the provider's method (totp, password…)
 * @param input code | password | text | credentials | redirect
 * @param prompt text to show above the field; null = the renderer's own
 * @param actionId the action waiting for the proof
 * @param digits the length of a numeric code answer (numeric keypad, {@code one-time-code}); null =
 *     not a fixed-length code (3.4)
 * @param enrolment the caller has not set the verifier up yet: draw the QR code, ask for the first
 *     code; null otherwise (3.4)
 * @param url input {@code redirect}: where to send the user to confirm (open it in a popup and send
 *     back what the callback posts); null otherwise (3.4)
 */
public record StepUpChallengeDto(
    String challenge,
    String method,
    String input,
    String prompt,
    String actionId,
    Integer digits,
    StepUpEnrolmentDto enrolment,
    String url) {

  /** The 3.0 shape: no digits, no enrolment, no redirect. */
  public StepUpChallengeDto(
      String challenge, String method, String input, String prompt, String actionId) {
    this(challenge, method, input, prompt, actionId, null, null, null);
  }
}
