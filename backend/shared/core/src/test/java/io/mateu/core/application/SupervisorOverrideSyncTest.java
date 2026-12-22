package io.mateu.core.application;

import static org.assertj.core.api.Assertions.assertThat;

import io.mateu.core.infra.security.stepup.StepUpGate;
import io.mateu.core.infra.security.stepup.StepUpVerifyActionRunner;
import io.mateu.core.testutil.TestIdentities;
import io.mateu.core.testutil.TestMateu;
import io.mateu.dtos.RunActionRqDto;
import io.mateu.dtos.StepUpChallengeDto;
import io.mateu.dtos.UICommandTypeDto;
import io.mateu.dtos.UIIncrementDto;
import io.mateu.uidl.annotations.Action;
import io.mateu.uidl.annotations.StepUp;
import io.mateu.uidl.annotations.UI;
import io.mateu.uidl.audit.ActionAuditEvent;
import io.mateu.uidl.audit.ActionAuditListener;
import io.mateu.uidl.interfaces.HttpRequest;
import io.mateu.uidl.security.CallerIdentity;
import io.mateu.uidl.security.StepUpApproval;
import io.mateu.uidl.security.StepUpInput;
import io.mateu.uidl.security.StepUpProvider;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.concurrent.atomic.AtomicReference;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

/**
 * Supervisor override ({@code @StepUp} with a {@link StepUpInput#credentials} provider): a clerk
 * who may not run an action alone gets it approved by ANOTHER user, who types their own id and
 * secret in the prompt. The action runs once, receives who approved it, and the audit trail hears
 * it. A caller who holds the authority runs it without being asked.
 */
class SupervisorOverrideSyncTest {

  static final AtomicReference<StepUpApproval> RECEIVED = new AtomicReference<>();
  static final List<ActionAuditEvent> EVENTS = new CopyOnWriteArrayList<>();

  @SuppressWarnings("unused")
  @UI("/override-price")
  public static class PriceOverride {
    String order = "O-1";
    int price = 80;

    @Action
    @StepUp(method = "supervisor", permissions = "prices.override")
    public String overridePrice(StepUpApproval approval) {
      RECEIVED.set(approval);
      return "Price " + price + (approval != null ? " approved by " + approval.userId() : "");
    }
  }

  /** Demo users: id → (PIN, identity). */
  public static class Supervisors implements StepUpProvider {
    static final Map<String, String> PINS = Map.of("ana", "4321", "bob", "1111", "clerk", "0000");
    static final Map<String, CallerIdentity> USERS =
        Map.of(
            "ana",
                new CallerIdentity(
                    "ana", List.of("supervisor"), List.of(), List.of(), List.of("prices.override")),
            "bob", CallerIdentity.withRoles("bob", List.of("clerk")),
            "clerk", CallerIdentity.withRoles("clerk", List.of("clerk")));

    @Override
    public String method() {
      return "supervisor";
    }

    @Override
    public StepUpInput input() {
      return StepUpInput.credentials;
    }

    @Override
    public CallerIdentity approve(
        String userId, String secret, CallerIdentity caller, HttpRequest httpRequest) {
      var pin = PINS.get(userId);
      if (pin == null
          || !MessageDigest.isEqual(
              pin.getBytes(StandardCharsets.UTF_8), secret.getBytes(StandardCharsets.UTF_8))) {
        return null;
      }
      return USERS.get(userId);
    }
  }

  public static class Recording implements ActionAuditListener {
    @Override
    public void onAction(ActionAuditEvent event) {
      EVENTS.add(event);
    }
  }

  static TestMateu mateu;

  @BeforeAll
  static void boot() {
    mateu =
        TestMateu.withUisAndBeans(List.of(new Supervisors(), new Recording()), PriceOverride.class);
  }

  @AfterAll
  static void shutdown() {
    mateu.close();
  }

  @BeforeEach
  void reset() {
    io.mateu.core.infra.security.stepup.StepUpTestSupport.resetAll();
    RECEIVED.set(null);
    EVENTS.clear();
  }

  @Test
  void theClerkIsAskedForAnotherUsersCredentials() {
    var answer = mateu.run(override(), clerk("c-ask"));
    var challenge = challengeOf(answer);
    assertThat(challenge.input()).isEqualTo("credentials");
    assertThat(challenge.method()).isEqualTo("supervisor");
    assertThat(RECEIVED.get()).isNull();
    // the challenge never names who may approve, nor carries anything typed
    assertThat(String.valueOf(answer)).doesNotContain("4321");
  }

  @Test
  void aSupervisorApprovesAndTheActionReceivesAndAuditsTheApproval() {
    var headers = clerk("c-ok");
    var challenge = challengeOf(mateu.run(override(), headers));
    var verified = verify(challenge, "ana", "4321", headers);
    assertThat(verified).containsKey("proof");
    // the proof never carries the PIN
    assertThat((String) verified.get("proof")).doesNotContain("4321");
    var answer = mateu.run(override(), withProof(headers, (String) verified.get("proof")));
    assertThat(answer.messages()).extracting("text").containsExactly("Price 80 approved by ana");
    var approval = RECEIVED.get();
    assertThat(approval.userId()).isEqualTo("ana");
    assertThat(approval.name()).isEqualTo("ana");
    assertThat(approval.method()).isEqualTo("supervisor");
    assertThat(approval.override()).isTrue();
    assertThat(approval.at()).isNotNull();
    assertThat(EVENTS)
        .filteredOn(e -> "overridePrice".equals(e.actionId()) && e.approval() != null)
        .singleElement()
        .satisfies(e -> assertThat(e.approval().userId()).isEqualTo("ana"));
  }

  @Test
  void aCallerHoldingThePermissionRunsWithoutBeingAsked() {
    var answer = mateu.run(override(), withPermission("boss", "prices.override"));
    assertThat(answer.commands()).noneMatch(c -> c.type() == UICommandTypeDto.StepUpRequired);
    assertThat(answer.messages()).extracting("text").containsExactly("Price 80");
    assertThat(RECEIVED.get()).isNull();
  }

  @Test
  void wrongPinAndUnknownUserAreToldTheSame() {
    var headers = clerk("c-wrong");
    var challenge = challengeOf(mateu.run(override(), headers));
    assertThat(verify(challenge, "ana", "9999", headers))
        .containsEntry("error", StepUpVerifyActionRunner.WRONG_CREDENTIALS);
    assertThat(verify(challenge, "nobody", "9999", headers))
        .containsEntry("error", StepUpVerifyActionRunner.WRONG_CREDENTIALS);
  }

  @Test
  void anApproverWithoutThePermissionIsRefusedLikeWrongCredentials() {
    var headers = clerk("c-noauth");
    var challenge = challengeOf(mateu.run(override(), headers));
    assertThat(verify(challenge, "bob", "1111", headers))
        .containsEntry("error", StepUpVerifyActionRunner.WRONG_CREDENTIALS);
  }

  @Test
  void theCallerCannotApproveThemselves() {
    var headers = TestIdentities.headersFor("clerk", "clerk");
    var challenge = challengeOf(mateu.run(override(), headers));
    assertThat(verify(challenge, "clerk", "0000", headers))
        .containsEntry("error", StepUpVerifyActionRunner.SELF_APPROVAL);
    assertThat(verify(challenge, " CLERK ", "0000", headers))
        .containsEntry("error", StepUpVerifyActionRunner.SELF_APPROVAL);
  }

  @Test
  void failedOverridesAreRateLimited() {
    var headers = clerk("c-limit");
    var challenge = challengeOf(mateu.run(override(), headers));
    for (int i = 0; i < StepUpVerifyActionRunner.MAX_FAILURES; i++) {
      assertThat(verify(challenge, "ana", "0000", headers))
          .containsEntry("error", StepUpVerifyActionRunner.WRONG_CREDENTIALS);
    }
    assertThat(verify(challenge, "ana", "4321", headers))
        .containsEntry("error", StepUpVerifyActionRunner.TOO_MANY);
  }

  @Test
  void anOverrideWithoutAUserIdApprovesNothing() {
    var headers = clerk("c-nouser");
    var challenge = challengeOf(mateu.run(override(), headers));
    assertThat(verify(challenge, null, "4321", headers))
        .containsEntry("error", StepUpVerifyActionRunner.WRONG_CREDENTIALS);
  }

  // ---------------------------------------------------------------------------------------------

  private static Map<String, String> clerk(String name) {
    return TestIdentities.headersFor(name, "clerk");
  }

  private static Map<String, String> withPermission(String name, String permission) {
    var headers = new HashMap<>(TestIdentities.headersFor(name, "clerk"));
    headers.put(TestIdentities.PERMISSIONS_HEADER, permission);
    return headers;
  }

  private static Map<String, String> withProof(Map<String, String> headers, String proof) {
    var copy = new HashMap<>(headers);
    copy.put(StepUpGate.HEADER, proof);
    return copy;
  }

  private static RunActionRqDto override() {
    return RunActionRqDto.builder()
        .route("/override-price")
        .actionId("overridePrice")
        .serverSideType(PriceOverride.class.getName())
        .initiatorComponentId("cmp-1")
        .componentState(Map.of("order", "O-1", "price", 80))
        .build();
  }

  private static StepUpChallengeDto challengeOf(UIIncrementDto answer) {
    return answer.commands().stream()
        .filter(c -> c.type() == UICommandTypeDto.StepUpRequired)
        .map(c -> (StepUpChallengeDto) c.data())
        .findFirst()
        .orElseThrow(() -> new AssertionError("no StepUpRequired in " + answer));
  }

  @SuppressWarnings("unchecked")
  private static Map<String, Object> verify(
      StepUpChallengeDto challenge, String user, String pin, Map<String, String> headers) {
    var parameters = new HashMap<String, Object>();
    parameters.put("challenge", challenge.challenge());
    parameters.put("response", pin);
    if (user != null) {
      parameters.put("user", user);
    }
    var answer =
        mateu.run(
            RunActionRqDto.builder()
                .route("/override-price")
                .actionId(StepUpVerifyActionRunner.ACTION_ID)
                .serverSideType(PriceOverride.class.getName())
                .parameters(parameters)
                .build(),
            headers);
    return answer.fragments().stream()
        .map(f -> f.data())
        .filter(d -> d instanceof Map<?, ?> m && m.containsKey("_stepUp"))
        .map(d -> (Map<String, Object>) ((Map<String, Object>) d).get("_stepUp"))
        .findFirst()
        .orElseThrow(() -> new AssertionError("no _stepUp in " + answer));
  }
}
