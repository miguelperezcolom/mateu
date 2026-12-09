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
 * @param input code | password | text
 * @param prompt text to show above the field; null = the renderer's own
 * @param actionId the action waiting for the proof
 */
public record StepUpChallengeDto(
    String challenge, String method, String input, String prompt, String actionId) {}
