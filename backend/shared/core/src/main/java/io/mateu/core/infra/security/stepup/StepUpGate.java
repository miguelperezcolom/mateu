package io.mateu.core.infra.security.stepup;

import io.mateu.core.application.security.MateuForbiddenException;
import io.mateu.core.domain.Authorizer;
import io.mateu.core.infra.observability.RequestObservation;
import io.mateu.core.infra.reflection.MetaAnnotations;
import io.mateu.core.infra.security.IdentityResolver;
import io.mateu.dtos.MessageDto;
import io.mateu.dtos.NotificationPositionDto;
import io.mateu.dtos.NotificationVariantDto;
import io.mateu.dtos.StepUpChallengeDto;
import io.mateu.dtos.StepUpEnrolmentDto;
import io.mateu.dtos.UICommandDto;
import io.mateu.dtos.UICommandTypeDto;
import io.mateu.dtos.UIIncrementDto;
import io.mateu.uidl.UserFacingException;
import io.mateu.uidl.annotations.StepUp;
import io.mateu.uidl.interfaces.HttpRequest;
import io.mateu.uidl.security.CallerIdentity;
import io.mateu.uidl.security.StepUpApproval;
import io.mateu.uidl.security.StepUpEnrolment;
import io.mateu.uidl.security.StepUpInput;
import io.mateu.uidl.security.StepUpProvider;
import java.lang.reflect.AnnotatedElement;
import java.time.Duration;
import java.time.Instant;
import java.util.Arrays;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import lombok.extern.slf4j.Slf4j;

/**
 * Where a {@link StepUp} action is held until the request carries a valid proof: called right
 * before the action runs — after every other check it is subject to and before its Idempotency-Key
 * is claimed (so a request answered with a challenge never claims the key).
 *
 * <p>Valid = issued here ({@link StepUpTokens}), not expired, never used before, for the provider's
 * method and bound to exactly this caller, view, action and payload. Anything else answers {@code
 * StepUpRequired}; the action does not run.
 */
@Slf4j
public final class StepUpGate {

  /** The request header carrying the proof. */
  public static final String HEADER = "X-Mateu-Step-Up";

  /** The request attribute holding the {@link StepUpApproval} of the action that runs. */
  static final String APPROVAL_ATTRIBUTE = "mateu.stepUp.approval";

  public static final String REQUIRED_TITLE = "Confirm it's you";
  public static final String REQUIRED_TEXT =
      "This action needs you to confirm your identity first.";
  public static final String UNAVAILABLE_TEXT =
      "This action needs you to confirm your identity, and the app offers no way to do it.";

  /** Proofs already used, by id, with their expiry. Bounded; expired ones are dropped. */
  private static final Map<String, Long> USED =
      Collections.synchronizedMap(
          new LinkedHashMap<>(64, 0.75f, false) {
            @Override
            protected boolean removeEldestEntry(Map.Entry<String, Long> eldest) {
              return size() > 50_000;
            }
          });

  private StepUpGate() {}

  /**
   * Holds the action {@code member} of {@code instanceClass} until the request proves a step-up:
   * the member's own {@code @StepUp}, else one on the class naming the request's action.
   */
  public static void check(
      AnnotatedElement member, Class<?> instanceClass, HttpRequest httpRequest) {
    var declared = member != null ? MetaAnnotations.find(member, StepUp.class) : null;
    if (declared != null) {
      require(declared, httpRequest);
      return;
    }
    checkClass(instanceClass, httpRequest);
  }

  /** A class-level {@code @StepUp} naming the request's action (crud writes, editable views). */
  public static void checkClass(Class<?> instanceClass, HttpRequest httpRequest) {
    if (instanceClass == null || httpRequest == null) {
      return;
    }
    var declared = MetaAnnotations.find(instanceClass, StepUp.class);
    if (declared == null) {
      return;
    }
    var rq = httpRequest.runActionRq();
    var actionId = rq != null ? rq.actionId() : null;
    if (actionId != null && Arrays.asList(declared.actions()).contains(actionId)) {
      require(declared, httpRequest);
    }
  }

  static void require(StepUp declared, HttpRequest httpRequest) {
    require(
        declared.maxAge(),
        declared.method(),
        List.of(declared.roles()),
        List.of(declared.permissions()),
        httpRequest);
  }

  /**
   * Holds a proxied call of a source whose catalogue entry declares {@code stepUp:} — the same
   * proof as an action, bound to this {@code __restfetch__} request (the source it names included).
   */
  public static void require(io.mateu.uidl.data.StepUpPolicy policy, HttpRequest httpRequest) {
    if (policy != null) {
      require(policy.maxAge(), policy.method(), httpRequest);
    }
  }

  static void require(String maxAgeText, String method, HttpRequest httpRequest) {
    require(maxAgeText, method, List.of(), List.of(), httpRequest);
  }

  static void require(
      String maxAgeText,
      String method,
      List<String> roles,
      List<String> permissions,
      HttpRequest httpRequest) {
    var identity = IdentityResolver.resolve(httpRequest);
    if (identity.name() == null || identity.name().isBlank()) {
      // a proof is bound to who confirmed: there is nobody to confirm for an anonymous caller
      log.warn("Refused a @StepUp action: the caller is not signed in");
      throw new MateuForbiddenException("@StepUp needs a signed-in caller");
    }
    if (holdsAuthority(identity, roles, permissions)) {
      // conditional step-up: the caller holds the authority the action needs — nobody to ask
      return;
    }
    var provider = StepUpProviders.find(method);
    if (provider == null) {
      log.error(
          "A @StepUp action{} was refused: no StepUpProvider{} is registered",
          method == null || method.isBlank() ? "" : " (method " + method + ")",
          method == null || method.isBlank() ? "" : " for it");
      throw new UserFacingException(REQUIRED_TITLE, UNAVAILABLE_TEXT);
    }
    var binding = StepUpTokens.Binding.of(httpRequest);
    var token = header(httpRequest);
    if (token != null) {
      var proof = consume(token, provider.method(), binding);
      if (proof != null) {
        approved(httpRequest, proof);
        return;
      }
    }
    var maxAge = maxAgeSeconds(maxAgeText);
    throw new StepUpRequiredException(
        new StepUpChallengeDto(
            StepUpTokens.challenge(provider.method(), maxAge, binding, roles, permissions),
            provider.method(),
            provider.input().name(),
            provider.prompt(identity, httpRequest),
            binding.actionId(),
            provider.digits() > 0 ? provider.digits() : null,
            enrolmentOf(provider, identity, httpRequest),
            provider.input() == StepUpInput.redirect
                ? provider.redirectUrl(identity, httpRequest)
                : null));
  }

  /** The caller's enrolment, with its QR code, when the verifier has one for them. */
  static StepUpEnrolmentDto enrolmentOf(
      StepUpProvider provider, CallerIdentity identity, HttpRequest httpRequest) {
    if (provider.input() != StepUpInput.code) {
      return null;
    }
    StepUpEnrolment enrolment;
    try {
      enrolment = provider.enrolment(identity, httpRequest);
    } catch (RuntimeException e) {
      log.error("A step-up enrolment could not be started: {}", e.getClass().getSimpleName());
      return null;
    }
    if (enrolment == null || enrolment.uri() == null) {
      return null;
    }
    String qr;
    try {
      qr = QrCode.encode(enrolment.uri(), QrCode.Ecc.M).toSvgDataUrl(4);
    } catch (IllegalArgumentException tooLong) {
      qr = null;
    }
    return new StepUpEnrolmentDto(enrolment.uri(), enrolment.secret(), qr);
  }

  /**
   * Whether {@code caller} holds the authority a conditional {@code @StepUp} names: none named →
   * false (always asked); else the {@code @EyesOnly} rule over the roles and the permissions.
   */
  static boolean holdsAuthority(
      CallerIdentity caller, List<String> roles, List<String> permissions) {
    if (roles.isEmpty() && permissions.isEmpty()) {
      return false;
    }
    return Authorizer.matches(
        caller,
        roles.toArray(String[]::new),
        new String[0],
        new String[0],
        permissions.toArray(String[]::new));
  }

  /** The proof when {@code token} is a fresh one for this binding (marked used); else null. */
  static StepUpTokens.Proof consume(String token, String method, StepUpTokens.Binding binding) {
    var proof = StepUpTokens.readProof(token);
    if (proof == null || !method.equals(proof.method()) || !binding.equals(proof.binding())) {
      return null;
    }
    var id = StepUpTokens.idOf(token);
    var now = StepUpTokens.now();
    synchronized (USED) {
      USED.values().removeIf(expires -> expires < now);
      if (USED.containsKey(id)) {
        return null;
      }
      USED.put(id, proof.expires());
    }
    return proof;
  }

  /**
   * The action runs on {@code proof}: who approved it is kept on the request — the action's {@link
   * StepUpApproval} parameter — and on its audit event.
   */
  static void approved(HttpRequest httpRequest, StepUpTokens.Proof proof) {
    var approver = proof.approver();
    var userId = approver.userId();
    var name = approver.name();
    if (userId == null || userId.isBlank()) {
      var caller = IdentityResolver.resolve(httpRequest);
      userId = caller.name();
      name = name == null || name.isBlank() ? caller.name() : name;
    }
    var approval =
        new StepUpApproval(
            userId,
            name == null || name.isBlank() ? null : name,
            proof.method(),
            Instant.ofEpochSecond(proof.confirmedAt()),
            approver.override());
    try {
      httpRequest.setAttribute(APPROVAL_ATTRIBUTE, approval);
    } catch (RuntimeException noAttributes) {
      // a request with no attribute storage: the action runs without its approval parameter
    }
    RequestObservation.approval(httpRequest, approval);
    if (approval.override()) {
      log.info("Supervisor override: action {} approved by {}", proof.binding().actionId(), userId);
    }
  }

  /** Who approved the action this request runs, or null (no {@code @StepUp}, or not needed). */
  public static StepUpApproval approvalOf(HttpRequest httpRequest) {
    if (httpRequest == null) {
      return null;
    }
    try {
      return httpRequest.getAttribute(APPROVAL_ATTRIBUTE) instanceof StepUpApproval approval
          ? approval
          : null;
    } catch (RuntimeException noAttributes) {
      return null;
    }
  }

  /** The answer to a held action: the challenge, and a message for renderers that cannot ask. */
  public static UIIncrementDto answer(StepUpRequiredException required, HttpRequest httpRequest) {
    var rq = httpRequest != null ? httpRequest.runActionRq() : null;
    var initiator =
        rq != null && rq.initiatorComponentId() != null ? rq.initiatorComponentId() : "";
    return UIIncrementDto.builder()
        .commands(
            List.of(
                new UICommandDto(initiator, UICommandTypeDto.StepUpRequired, required.challenge())))
        .messages(
            List.of(
                MessageDto.builder()
                    .variant(NotificationVariantDto.warning)
                    .position(NotificationPositionDto.middle)
                    .title(REQUIRED_TITLE)
                    .text(REQUIRED_TEXT)
                    .duration(0)
                    .build()))
        .fragments(List.of())
        .build();
  }

  static long maxAgeSeconds(String maxAge) {
    try {
      var seconds = Duration.parse(maxAge).getSeconds();
      if (seconds > 0) {
        return seconds;
      }
    } catch (RuntimeException e) {
      // falls through
    }
    log.warn("@StepUp(maxAge = \"{}\") is not a positive ISO-8601 duration: PT5M used", maxAge);
    return 300;
  }

  private static String header(HttpRequest httpRequest) {
    try {
      var value = httpRequest.getHeaderValue(HEADER);
      return value == null || value.isBlank() ? null : value.trim();
    } catch (RuntimeException e) {
      return null;
    }
  }

  /** Forgets the used proofs (tests). */
  static void reset() {
    USED.clear();
  }
}
