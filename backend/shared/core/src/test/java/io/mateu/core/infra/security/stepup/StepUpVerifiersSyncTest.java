package io.mateu.core.infra.security.stepup;

import static org.assertj.core.api.Assertions.assertThat;

import io.mateu.core.testutil.TestIdentities;
import io.mateu.core.testutil.TestMateu;
import io.mateu.dtos.RunActionRqDto;
import io.mateu.dtos.StepUpChallengeDto;
import io.mateu.dtos.UICommandTypeDto;
import io.mateu.dtos.UIIncrementDto;
import io.mateu.uidl.annotations.Action;
import io.mateu.uidl.annotations.StepUp;
import io.mateu.uidl.annotations.UI;
import io.mateu.uidl.audit.StepUpAuditEvent;
import io.mateu.uidl.audit.StepUpAuditListener;
import io.mateu.uidl.security.CallerIdentity;
import io.mateu.uidl.security.InMemoryStepUpSecretRepository;
import io.mateu.uidl.security.StepUpApproval;
import io.mateu.uidl.security.StepUpDirectory;
import io.mateu.uidl.security.StepUpPins;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.concurrent.atomic.AtomicReference;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

/**
 * Mateu's own step-up verifiers, end to end: TOTP with enrolment by QR code, the supervisor
 * override with an authenticator code or a PIN (with lock-out), the app-wide default method, and
 * the audit of every answer.
 */
class StepUpVerifiersSyncTest {

  static final AtomicReference<StepUpApproval> RECEIVED = new AtomicReference<>();
  static final List<StepUpAuditEvent> AUDIT = new CopyOnWriteArrayList<>();
  static final InMemoryStepUpSecretRepository SECRETS = new InMemoryStepUpSecretRepository();

  @SuppressWarnings("unused")
  @UI("/verifiers")
  public static class Desk {
    int amount = 100;

    @Action
    @StepUp(method = "totp")
    public String transfer(StepUpApproval approval) {
      RECEIVED.set(approval);
      return "Transferred " + amount;
    }

    @Action
    @StepUp(method = "supervisor-totp", roles = "supervisor")
    public String waive(StepUpApproval approval) {
      RECEIVED.set(approval);
      return "Waived by " + approval.userId();
    }

    @Action
    @StepUp(method = "supervisor-pin", roles = "supervisor")
    public String refund(StepUpApproval approval) {
      RECEIVED.set(approval);
      return "Refunded by " + approval.userId();
    }

    @Action
    @StepUp
    public String byDefault() {
      return "Done";
    }
  }

  static final Map<String, String> PINS =
      Map.of(
          "lucia", StepUpPins.hash("2468", 1_000),
          "pau", StepUpPins.hash("1357", 1_000),
          "clerk", StepUpPins.hash("0000", 1_000));

  public static class Directory implements StepUpDirectory {
    @Override
    public CallerIdentity find(String userId) {
      return switch (userId) {
        case "lucia", "pau" -> CallerIdentity.withRoles(userId, List.of("supervisor"));
        case "clerk" -> CallerIdentity.withRoles("clerk", List.of("clerk"));
        default -> null;
      };
    }
  }

  public static class Pins implements StepUpPins {
    @Override
    public String pinHashFor(String userId) {
      return PINS.get(userId);
    }
  }

  public static class Audit implements StepUpAuditListener {
    @Override
    public void onStepUp(StepUpAuditEvent event) {
      AUDIT.add(event);
    }
  }

  static TestMateu mateu;
  static final long T0 = 1_800_000_000L;

  @BeforeAll
  static void boot() {
    mateu =
        TestMateu.withUisAndBeans(
            List.of(SECRETS, new Directory(), new Pins(), new Audit()), Desk.class);
  }

  @AfterAll
  static void shutdown() {
    mateu.close();
  }

  @BeforeEach
  void reset() {
    StepUpTestSupport.resetAll();
    RECEIVED.set(null);
    AUDIT.clear();
    at(T0);
  }

  @AfterEach
  void restoreClock() {
    StepUpTokens.clock = Clock.systemUTC();
    System.clearProperty(StepUpSettings.DEFAULT_METHOD);
    System.clearProperty(StepUpSettings.TOTP_ENROL_ON_FIRST_USE);
  }

  // ── TOTP with enrolment ──────────────────────────────────────────────────────────────────────

  @Test
  void aCallerWithNoAuthenticatorEnrolsOneByQrCodeAndTheFirstCodeConfirms() {
    var headers = TestIdentities.headersFor("nora", "clerk");
    var challenge = challengeOf(mateu.run(rq("transfer"), headers));
    assertThat(challenge.input()).isEqualTo("code");
    assertThat(challenge.digits()).isEqualTo(6);
    var enrolment = challenge.enrolment();
    assertThat(enrolment).isNotNull();
    assertThat(enrolment.uri())
        .startsWith("otpauth://totp/Mateu:nora?secret=" + enrolment.secret());
    assertThat(enrolment.qr()).startsWith("data:image/svg+xml;base64,");

    // asked again before confirming: the same secret (the QR the user is scanning stays valid)
    assertThat(challengeOf(mateu.run(rq("transfer"), headers)).enrolment().secret())
        .isEqualTo(enrolment.secret());

    var code = Totp.code(enrolment.secret(), T0);
    var verified = verify(challenge, null, code, headers);
    assertThat(verified).containsKey("proof");
    assertThat(
            mateu
                .run(rq("transfer"), withProof(headers, (String) verified.get("proof")))
                .messages())
        .extracting("text")
        .containsExactly("Transferred 100");
    assertThat(AUDIT)
        .extracting(StepUpAuditEvent::outcome)
        .containsExactly(StepUpAuditEvent.Outcome.enrolled, StepUpAuditEvent.Outcome.confirmed);
    assertThat(AUDIT.get(0).actionId()).isEqualTo("transfer");

    // enrolled: the next challenge shows no QR, and the same code cannot be used again
    at(T0 + 10);
    var next = challengeOf(mateu.run(rq("transfer"), headers));
    assertThat(next.enrolment()).isNull();
    assertThat(verify(next, null, code, headers))
        .containsEntry("error", StepUpVerifyActionRunner.WRONG);
    at(T0 + 30);
    assertThat(verify(next, null, Totp.code(enrolment.secret(), T0 + 30), headers))
        .containsKey("proof");
  }

  @Test
  void aWrongFirstCodeEnrolsNothing() {
    var headers = TestIdentities.headersFor("omar", "clerk");
    var challenge = challengeOf(mateu.run(rq("transfer"), headers));
    var secret = challenge.enrolment().secret();
    var wrong = Totp.code(secret, T0 + 300);
    assertThat(verify(challenge, null, wrong, headers))
        .containsEntry("error", StepUpVerifyActionRunner.WRONG);
    assertThat(new StepUpSecretVault(SECRETS).confirmed("omar")).isNull();
    assertThat(AUDIT)
        .extracting(StepUpAuditEvent::outcome)
        .containsExactly(StepUpAuditEvent.Outcome.refused);
  }

  @Test
  void enrolmentAtThePromptCanBeTurnedOff() {
    System.setProperty(StepUpSettings.TOTP_ENROL_ON_FIRST_USE, "false");
    var challenge =
        challengeOf(mateu.run(rq("transfer"), TestIdentities.headersFor("pia", "clerk")));
    assertThat(challenge.enrolment()).isNull();
  }

  // ── supervisor override with an authenticator code ───────────────────────────────────────────

  @Test
  void aSupervisorApprovesWithTheirAuthenticatorCode() {
    var secret = Totp.newSecret();
    new StepUpSecretVault(SECRETS).confirm("lucia", secret);
    var headers = TestIdentities.headersFor("clerk", "clerk");
    var challenge = challengeOf(mateu.run(rq("waive"), headers));
    assertThat(challenge.input()).isEqualTo("credentials");
    assertThat(challenge.digits()).isEqualTo(6);
    assertThat(challenge.enrolment()).isNull();
    var verified = verify(challenge, "lucia", Totp.code(secret, T0), headers);
    assertThat(verified).containsKey("proof");
    var answer = mateu.run(rq("waive"), withProof(headers, (String) verified.get("proof")));
    assertThat(answer.messages()).extracting("text").containsExactly("Waived by lucia");
    assertThat(RECEIVED.get().override()).isTrue();
    assertThat(RECEIVED.get().method()).isEqualTo("supervisor-totp");
    var confirmed = AUDIT.get(AUDIT.size() - 1);
    assertThat(confirmed.outcome()).isEqualTo(StepUpAuditEvent.Outcome.confirmed);
    assertThat(confirmed.caller()).isEqualTo("clerk");
    assertThat(confirmed.approver()).isEqualTo("lucia");
    assertThat(confirmed.input()).isEqualTo("credentials");
    // the same code is not accepted twice
    var again = challengeOf(mateu.run(rq("waive"), headers));
    assertThat(verify(again, "lucia", Totp.code(secret, T0), headers))
        .containsEntry("error", StepUpVerifyActionRunner.WRONG_CREDENTIALS);
  }

  @Test
  void anApproverWithNoAuthenticatorApprovesNothing() {
    var headers = TestIdentities.headersFor("clerk", "clerk");
    var challenge = challengeOf(mateu.run(rq("waive"), headers));
    assertThat(verify(challenge, "pau", "123456", headers))
        .containsEntry("error", StepUpVerifyActionRunner.WRONG_CREDENTIALS);
    assertThat(verify(challenge, "nobody", "123456", headers))
        .containsEntry("error", StepUpVerifyActionRunner.WRONG_CREDENTIALS);
  }

  // ── supervisor override with a PIN, lock-out ─────────────────────────────────────────────────

  @Test
  void aSupervisorApprovesWithTheirPin() {
    var headers = TestIdentities.headersFor("clerk", "clerk");
    var challenge = challengeOf(mateu.run(rq("refund"), headers));
    assertThat(challenge.digits()).isNull();
    var verified = verify(challenge, "pau", "1357", headers);
    assertThat(verified).containsKey("proof");
    assertThat(
            mateu.run(rq("refund"), withProof(headers, (String) verified.get("proof"))).messages())
        .extracting("text")
        .containsExactly("Refunded by pau");
  }

  @Test
  void anApproverWhoseIdFailsRepeatedlyIsLockedOutWhoeverAsks() {
    // five failures from five different clerks: each within its own attempt limit
    for (int i = 0; i < 5; i++) {
      var headers = TestIdentities.headersFor("clerk-" + i, "clerk");
      var challenge = challengeOf(mateu.run(rq("refund"), headers));
      assertThat(verify(challenge, "lucia", "9999", headers))
          .containsEntry("error", StepUpVerifyActionRunner.WRONG_CREDENTIALS);
    }
    var headers = TestIdentities.headersFor("clerk-x", "clerk");
    var challenge = challengeOf(mateu.run(rq("refund"), headers));
    // even the right PIN: locked
    assertThat(verify(challenge, "lucia", "2468", headers))
        .containsEntry("error", StepUpVerifyActionRunner.LOCKED_OUT);
    assertThat(AUDIT.get(AUDIT.size() - 1).outcome()).isEqualTo(StepUpAuditEvent.Outcome.lockedOut);
    // another approver is not affected
    assertThat(verify(challenge, "pau", "1357", headers)).containsKey("proof");
    // the lock lifts after the lock-out period
    at(T0 + 16 * 60);
    var later = challengeOf(mateu.run(rq("refund"), headers));
    assertThat(verify(later, "lucia", "2468", headers)).containsKey("proof");
  }

  @Test
  void theAuditOfARefusalNeverCarriesWhatWasTyped() {
    var headers = TestIdentities.headersFor("clerk", "clerk");
    var challenge = challengeOf(mateu.run(rq("refund"), headers));
    verify(challenge, "lucia-typo", "2468", headers);
    var refused = AUDIT.get(AUDIT.size() - 1);
    assertThat(refused.outcome()).isEqualTo(StepUpAuditEvent.Outcome.refused);
    assertThat(refused.approver()).isNull();
    assertThat(refused.toString()).doesNotContain("lucia-typo").doesNotContain("2468");
    assertThat(refused.method()).isEqualTo("supervisor-pin");
    assertThat(refused.actionId()).isEqualTo("refund");
  }

  // ── picking the verifier ─────────────────────────────────────────────────────────────────────

  @Test
  void theAppPicksTheDefaultVerifier() {
    System.setProperty(StepUpSettings.DEFAULT_METHOD, "supervisor-pin");
    var challenge =
        challengeOf(mateu.run(rq("byDefault"), TestIdentities.headersFor("clerk", "clerk")));
    assertThat(challenge.method()).isEqualTo("supervisor-pin");
    assertThat(challenge.input()).isEqualTo("credentials");
  }

  // ─────────────────────────────────────────────────────────────────────────────────────────────

  static void at(long epochSecond) {
    StepUpTokens.clock = Clock.fixed(Instant.ofEpochSecond(epochSecond), ZoneOffset.UTC);
  }

  private static Map<String, String> withProof(Map<String, String> headers, String proof) {
    var copy = new HashMap<>(headers);
    copy.put(StepUpGate.HEADER, proof);
    return copy;
  }

  private static RunActionRqDto rq(String actionId) {
    return RunActionRqDto.builder()
        .route("/verifiers")
        .actionId(actionId)
        .serverSideType(Desk.class.getName())
        .initiatorComponentId("cmp-1")
        .componentState(Map.of("amount", 100))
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
      StepUpChallengeDto challenge, String user, String response, Map<String, String> headers) {
    var parameters = new HashMap<String, Object>();
    parameters.put("challenge", challenge.challenge());
    parameters.put("response", response);
    if (user != null) {
      parameters.put("user", user);
    }
    var answer =
        mateu.run(
            RunActionRqDto.builder()
                .route("/verifiers")
                .actionId(StepUpVerifyActionRunner.ACTION_ID)
                .serverSideType(Desk.class.getName())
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
