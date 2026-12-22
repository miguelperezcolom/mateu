package io.mateu.core.infra.security.stepup;

import io.mateu.core.application.runaction.RunActionCommand;
import io.mateu.core.application.security.MateuForbiddenException;
import io.mateu.core.domain.Authorizer;
import io.mateu.core.domain.act.ActionRunner;
import io.mateu.core.infra.security.IdentityResolver;
import io.mateu.uidl.data.Data;
import io.mateu.uidl.interfaces.HttpRequest;
import io.mateu.uidl.security.CallerIdentity;
import io.mateu.uidl.security.StepUpInput;
import jakarta.inject.Named;
import jakarta.inject.Singleton;
import java.util.ArrayDeque;
import java.util.Collections;
import java.util.Deque;
import java.util.LinkedHashMap;
import java.util.Locale;
import java.util.Map;
import lombok.extern.slf4j.Slf4j;
import reactor.core.publisher.Flux;

/**
 * The reserved, app-level action {@value #ACTION_ID} of step-up authentication: parameters {@code
 * challenge} (as the server issued it), {@code response} (what the user typed) and — a supervisor
 * override ({@code credentials} input) — {@code user}, the approver's user id. Answers {@code
 * Data{_stepUp: {proof}}} when the provider confirms the caller, {@code Data{_stepUp: {error}}}
 * otherwise (the renderer keeps its dialog open). Failed attempts are limited per caller: {@value
 * #MAX_FAILURES} in {@value #WINDOW_SECONDS} seconds.
 */
@Slf4j
@Named
@Singleton
public class StepUpVerifyActionRunner implements ActionRunner {

  public static final String ACTION_ID = "_step-up-verify";
  public static final int MAX_FAILURES = 5;
  public static final long WINDOW_SECONDS = 300;

  public static final String EXPIRED = "This confirmation has expired. Try the action again.";
  public static final String WRONG = "That did not confirm it's you. Try again.";
  public static final String TOO_MANY = "Too many attempts. Wait a few minutes and try again.";
  public static final String WRONG_CREDENTIALS =
      "Those credentials cannot approve this action. Try again.";
  public static final String SELF_APPROVAL = "Someone else must approve this action.";

  /** Failed attempts, by caller hash: their times. Bounded. */
  private static final Map<String, Deque<Long>> FAILURES =
      Collections.synchronizedMap(
          new LinkedHashMap<>(64, 0.75f, true) {
            @Override
            protected boolean removeEldestEntry(Map.Entry<String, Deque<Long>> eldest) {
              return size() > 10_000;
            }
          });

  @Override
  public int priority() {
    return 100;
  }

  @Override
  public boolean supports(Object instance, String actionId, HttpRequest httpRequest) {
    return ACTION_ID.equals(actionId);
  }

  @Override
  public Flux<?> run(Object instance, RunActionCommand command) {
    var httpRequest = command.httpRequest();
    var identity = IdentityResolver.resolve(httpRequest);
    if (identity.name() == null || identity.name().isBlank()) {
      throw new MateuForbiddenException(ACTION_ID + ": the caller is not signed in");
    }
    var parameters = httpRequest.runActionRq().parameters();
    var challenge =
        StepUpTokens.readChallenge(text(parameters != null ? parameters.get("challenge") : null));
    var caller = StepUpTokens.Binding.of(httpRequest).caller();
    if (challenge == null || !challenge.binding().caller().equals(caller)) {
      return answer(Map.of("error", EXPIRED));
    }
    var provider = StepUpProviders.find(challenge.method());
    var credentials = provider != null && provider.input() == StepUpInput.credentials;
    String user = null;
    if (credentials) {
      user = text(parameters.get("user"));
      user = user == null || user.length() > 256 ? null : user.trim();
      if (user != null && sameUser(user, identity.name())) {
        // an override is someone ELSE's: refused before any provider is asked (no guess was made)
        return answer(Map.of("error", SELF_APPROVAL));
      }
    }
    // the attempt is counted BEFORE the provider is asked, and given back only when it confirms:
    // counted afterwards, every guess sent while another was being checked passed the limit
    var attempt = attempt(caller);
    if (attempt == null) {
      log.warn("Refused a step-up confirmation: too many failed attempts by the caller");
      return answer(Map.of("error", TOO_MANY));
    }
    var response = text(parameters.get("response"));
    if (provider == null
        || response == null
        || response.length() > 1024
        || (credentials && user == null)) {
      return answer(Map.of("error", credentials ? WRONG_CREDENTIALS : WRONG));
    }
    var approver = provider.approve(user, response, identity, httpRequest);
    if (approver == null) {
      if (credentials) {
        // never the user id typed (it may be a password typed in the wrong field), never the PIN
        log.info(
            "Supervisor override refused for action {}: the credentials approve nothing",
            challenge.binding().actionId());
      }
      return answer(Map.of("error", credentials ? WRONG_CREDENTIALS : WRONG));
    }
    if (credentials) {
      if (sameUser(approver.name(), identity.name())) {
        return answer(Map.of("error", SELF_APPROVAL));
      }
      if (!holdsAuthority(approver, challenge)) {
        // the same answer as wrong credentials: whether the user exists stays unsaid
        log.info(
            "Supervisor override refused for action {}: the approver lacks the authority",
            challenge.binding().actionId());
        return answer(Map.of("error", WRONG_CREDENTIALS));
      }
    }
    confirmed(caller, attempt);
    // never logs the response or the proof
    log.info("Step-up confirmed for action {}", challenge.binding().actionId());
    var proof =
        credentials
            ? StepUpTokens.proof(
                challenge,
                new StepUpTokens.Approver(
                    user, approver.name() == null ? "" : approver.name(), true))
            : StepUpTokens.proof(challenge);
    return answer(Map.of("proof", proof));
  }

  /** Whether two user names are the same user (case-insensitive, trimmed). */
  static boolean sameUser(String a, String b) {
    return a != null
        && b != null
        && !a.isBlank()
        && a.trim().toLowerCase(Locale.ROOT).equals(b.trim().toLowerCase(Locale.ROOT));
  }

  /** The approver holds the authority the challenge names (none named: any other user). */
  private static boolean holdsAuthority(CallerIdentity approver, StepUpTokens.Challenge challenge) {
    return Authorizer.matches(
        approver,
        challenge.roles().toArray(String[]::new),
        new String[0],
        new String[0],
        challenge.permissions().toArray(String[]::new));
  }

  private static Flux<?> answer(Map<String, Object> value) {
    return Flux.just(new Data(Map.of("_stepUp", value)));
  }

  private static String text(Object value) {
    return value instanceof String s && !s.isBlank() ? s : null;
  }

  /**
   * Counts one attempt of {@code caller} — failed until {@link #confirmed} says otherwise — and
   * answers it; null when the caller has no attempt left in the window.
   */
  private static Long attempt(String caller) {
    var now = System.currentTimeMillis() / 1000;
    synchronized (FAILURES) {
      var times = FAILURES.computeIfAbsent(caller, k -> new ArrayDeque<>());
      times.removeIf(t -> t < now - WINDOW_SECONDS);
      if (times.size() >= MAX_FAILURES) {
        return null;
      }
      Long attempt = now;
      times.add(attempt);
      return attempt;
    }
  }

  /** The attempt was the right answer: it does not count as a failure. */
  private static void confirmed(String caller, Long attempt) {
    synchronized (FAILURES) {
      var times = FAILURES.get(caller);
      if (times != null) {
        times.removeFirstOccurrence(attempt);
        if (times.isEmpty()) {
          FAILURES.remove(caller);
        }
      }
    }
  }

  /** Forgets the failures (tests). */
  static void reset() {
    FAILURES.clear();
  }
}
