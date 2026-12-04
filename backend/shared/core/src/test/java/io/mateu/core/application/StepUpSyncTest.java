package io.mateu.core.application;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import io.mateu.core.infra.declarative.orchestrators.crud.AutoCrud;
import io.mateu.core.infra.security.stepup.StepUpGate;
import io.mateu.core.infra.security.stepup.StepUpVerifyActionRunner;
import io.mateu.core.infra.security.stepup.Totp;
import io.mateu.core.testutil.TestIdentities;
import io.mateu.core.testutil.TestMateu;
import io.mateu.dtos.RunActionRqDto;
import io.mateu.dtos.StepUpChallengeDto;
import io.mateu.dtos.UICommandTypeDto;
import io.mateu.dtos.UIIncrementDto;
import io.mateu.uidl.annotations.Action;
import io.mateu.uidl.annotations.StepUp;
import io.mateu.uidl.annotations.UI;
import io.mateu.uidl.interfaces.CrudStore;
import io.mateu.uidl.interfaces.Identifiable;
import io.mateu.uidl.security.TotpSecrets;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.concurrent.atomic.AtomicInteger;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

/**
 * Step-up authentication ({@code @StepUp}): a protected action never runs without a proof the
 * server issued for exactly that caller, view, action and payload — the server answers a challenge
 * instead, the user confirms through {@code _step-up-verify}, and the repeated request runs once.
 */
class StepUpSyncTest {

  static final String SECRET = "JBSWY3DPEHPK3PXP";
  static final AtomicInteger TRANSFERS = new AtomicInteger();
  static final AtomicInteger OTHERS = new AtomicInteger();

  @SuppressWarnings("unused")
  @UI("/stepup-transfer")
  public static class Transfer {
    String to = "ES12";
    int amount = 100;

    @Action
    @StepUp(method = "totp")
    String transfer() {
      return "Sent " + amount + " to " + to + " (" + TRANSFERS.incrementAndGet() + ")";
    }

    @Action
    @StepUp(method = "sms")
    String viaSms() {
      TRANSFERS.incrementAndGet();
      return "sms";
    }

    @Action
    String other() {
      return "Other " + OTHERS.incrementAndGet();
    }
  }

  public static class Account implements Identifiable {
    String id;
    String name;

    public Account() {}

    Account(String id, String name) {
      this.id = id;
      this.name = name;
    }

    @Override
    public String id() {
      return id;
    }
  }

  static final List<Account> ACCOUNTS = new ArrayList<>();

  @UI("/stepup-accounts")
  @StepUp(actions = {"delete"})
  public static class Accounts extends AutoCrud<Account> {
    @Override
    public CrudStore<Account> store() {
      return new CrudStore<>() {
        @Override
        public Optional<Account> findById(String id) {
          return ACCOUNTS.stream().filter(a -> a.id.equals(id)).findFirst();
        }

        @Override
        public String save(Account entity) {
          ACCOUNTS.removeIf(a -> a.id.equals(entity.id));
          ACCOUNTS.add(entity);
          return entity.id;
        }

        @Override
        public List<Account> findAll() {
          return ACCOUNTS;
        }

        @Override
        public void deleteAllById(List<String> ids) {
          ACCOUNTS.removeIf(a -> ids.contains(a.id));
        }
      };
    }
  }

  static TestMateu mateu;

  @BeforeAll
  static void boot() {
    TotpSecrets secrets = caller -> SECRET;
    mateu = TestMateu.withUisAndBeans(List.of(secrets), Transfer.class, Accounts.class);
  }

  @AfterAll
  static void shutdown() {
    mateu.close();
  }

  @BeforeEach
  void reset() {
    TRANSFERS.set(0);
    OTHERS.set(0);
  }

  @Test
  void withoutAProofTheActionDoesNotRunAndAChallengeIsAnswered() {
    var answer = mateu.run(transfer(100), as("u-none"));
    assertThat(TRANSFERS.get()).isZero();
    var challenge = challengeOf(answer);
    assertThat(challenge.method()).isEqualTo("totp");
    assertThat(challenge.input()).isEqualTo("code");
    assertThat(challenge.actionId()).isEqualTo("transfer");
    // a renderer that cannot ask still says why nothing happened
    assertThat(answer.messages()).extracting("text").containsExactly(StepUpGate.REQUIRED_TEXT);
  }

  @Test
  void aValidProofRunsTheActionOnce() {
    var headers = as("u-valid");
    var proof = confirm(challengeOf(mateu.run(transfer(100), headers)), headers);
    var answer = mateu.run(transfer(100), withProof(headers, proof));
    assertThat(TRANSFERS.get()).isEqualTo(1);
    assertThat(answer.messages()).extracting("text").containsExactly("Sent 100 to ES12 (1)");
    // single use: the same proof again is a new challenge, the action does not run twice
    var again = mateu.run(transfer(100), withProof(headers, proof));
    assertThat(TRANSFERS.get()).isEqualTo(1);
    assertThat(challengeOf(again)).isNotNull();
  }

  @Test
  void aProofForAnotherPayloadIsRefused() {
    var headers = as("u-payload");
    var proof = confirm(challengeOf(mateu.run(transfer(100), headers)), headers);
    var answer = mateu.run(transfer(9_999), withProof(headers, proof));
    assertThat(TRANSFERS.get()).isZero();
    assertThat(challengeOf(answer)).isNotNull();
  }

  @Test
  void aProofForAnotherActionIsRefused() {
    var headers = as("u-action");
    var proof = confirm(challengeOf(mateu.run(transfer(100), headers)), headers);
    var crudDelete = mateu.run(deleteAccount("a1"), withProof(headers, proof));
    assertThat(challengeOf(crudDelete)).isNotNull();
  }

  @Test
  void aProofIssuedToSomeoneElseIsRefused() {
    var mine = as("u-owner");
    var proof = confirm(challengeOf(mateu.run(transfer(100), mine)), mine);
    var answer = mateu.run(transfer(100), withProof(as("u-thief"), proof));
    assertThat(TRANSFERS.get()).isZero();
    assertThat(challengeOf(answer)).isNotNull();
  }

  @Test
  void aForgedOrMalformedProofIsRefused() {
    var headers = as("u-forged");
    var answer = mateu.run(transfer(100), withProof(headers, "eyJ2MSJ9.AAAA"));
    assertThat(TRANSFERS.get()).isZero();
    assertThat(challengeOf(answer)).isNotNull();
  }

  @Test
  void aWrongCodeGivesNoProofAndTooManyAttemptsAreRefused() {
    var headers = as("u-wrong");
    var challenge = challengeOf(mateu.run(transfer(100), headers));
    for (int i = 0; i < StepUpVerifyActionRunner.MAX_FAILURES; i++) {
      assertThat(verify(challenge, "000000", headers))
          .containsEntry("error", StepUpVerifyActionRunner.WRONG);
    }
    // even the right code is refused now: the attempts are spent
    assertThat(verify(challenge, Totp.code(SECRET, now()), headers))
        .containsEntry("error", StepUpVerifyActionRunner.TOO_MANY);
  }

  @Test
  void aChallengeAnsweredBySomeoneElseIsRefused() {
    var challenge = challengeOf(mateu.run(transfer(100), as("u-asked")));
    assertThat(verify(challenge, Totp.code(SECRET, now()), as("u-other")))
        .containsEntry("error", StepUpVerifyActionRunner.EXPIRED);
  }

  @Test
  void anAnonymousCallerIsRefused() {
    assertThatThrownBy(() -> mateu.run(transfer(100))).isInstanceOf(RuntimeException.class);
    assertThat(TRANSFERS.get()).isZero();
  }

  @Test
  void anActionWhoseMethodHasNoProviderNeverRuns() {
    var answer =
        mateu.run(
            RunActionRqDto.builder()
                .route("/stepup-transfer")
                .actionId("viaSms")
                .serverSideType(Transfer.class.getName())
                .initiatorComponentId("cmp-1")
                .componentState(Map.of("to", "ES12", "amount", 100))
                .build(),
            as("u-sms"));
    assertThat(TRANSFERS.get()).isZero();
    assertThat(answer.messages()).extracting("text").containsExactly(StepUpGate.UNAVAILABLE_TEXT);
  }

  @Test
  void anUnprotectedActionRunsAsBefore() {
    mateu.run(
        RunActionRqDto.builder()
            .route("/stepup-transfer")
            .actionId("other")
            .serverSideType(Transfer.class.getName())
            .initiatorComponentId("cmp-1")
            .componentState(Map.of("to", "ES12", "amount", 100))
            .build(),
        as("u-other-action"));
    assertThat(OTHERS.get()).isEqualTo(1);
  }

  @Test
  void aClassLevelStepUpHoldsTheCrudActionsItNames() {
    ACCOUNTS.clear();
    ACCOUNTS.add(new Account("a1", "Savings"));
    var headers = as("u-crud");
    var held = mateu.run(deleteAccount("a1"), headers);
    assertThat(ACCOUNTS).hasSize(1);
    // the client verifies against the SAME view it was held on (a crud claims every action id:
    // _step-up-verify must still reach its runner)
    var verified =
        verify(
            challengeOf(held),
            Totp.code(SECRET, now()),
            headers,
            "/stepup-accounts",
            Accounts.class);
    assertThat(verified).containsKey("proof");
    var proof = (String) verified.get("proof");
    var done = mateu.run(deleteAccount("a1"), withProof(headers, proof));
    assertThat(ACCOUNTS).as(String.valueOf(done)).isEmpty();
  }

  // ---------------------------------------------------------------------------------------------

  private static long now() {
    return System.currentTimeMillis() / 1000;
  }

  /** A caller the framework authenticated — each test its own, so codes and attempts never mix. */
  private static Map<String, String> as(String role) {
    return TestIdentities.headersWithRoles(role);
  }

  private static Map<String, String> withProof(Map<String, String> headers, String proof) {
    var copy = new HashMap<>(headers);
    copy.put(StepUpGate.HEADER, proof);
    return copy;
  }

  private static RunActionRqDto transfer(int amount) {
    return RunActionRqDto.builder()
        .route("/stepup-transfer")
        .actionId("transfer")
        .serverSideType(Transfer.class.getName())
        .initiatorComponentId("cmp-1")
        .componentState(Map.of("to", "ES12", "amount", amount))
        .build();
  }

  private static RunActionRqDto deleteAccount(String id) {
    return RunActionRqDto.builder()
        .route("/stepup-accounts")
        .actionId("delete")
        .serverSideType(Accounts.class.getName())
        .initiatorComponentId("cmp-1")
        .componentState(Map.of("crud_selected_items", List.of(Map.of("id", id))))
        .build();
  }

  private static StepUpChallengeDto challengeOf(UIIncrementDto answer) {
    return answer.commands().stream()
        .filter(c -> c.type() == UICommandTypeDto.StepUpRequired)
        .map(c -> (StepUpChallengeDto) c.data())
        .findFirst()
        .orElseThrow(() -> new AssertionError("no StepUpRequired in " + answer));
  }

  private static Map<String, Object> verify(
      StepUpChallengeDto challenge, String code, Map<String, String> headers) {
    return verify(challenge, code, headers, "/stepup-transfer", Transfer.class);
  }

  @SuppressWarnings("unchecked")
  private static Map<String, Object> verify(
      StepUpChallengeDto challenge,
      String code,
      Map<String, String> headers,
      String route,
      Class<?> view) {
    var answer =
        mateu.run(
            RunActionRqDto.builder()
                .route(route)
                .actionId(StepUpVerifyActionRunner.ACTION_ID)
                .serverSideType(view.getName())
                .parameters(Map.of("challenge", challenge.challenge(), "response", code))
                .build(),
            headers);
    return answer.fragments().stream()
        .map(f -> f.data())
        .filter(d -> d instanceof Map<?, ?> m && m.containsKey("_stepUp"))
        .map(d -> (Map<String, Object>) ((Map<String, Object>) d).get("_stepUp"))
        .findFirst()
        .orElseThrow(() -> new AssertionError("no _stepUp in " + answer));
  }

  private static String confirm(StepUpChallengeDto challenge, Map<String, String> headers) {
    var answer = verify(challenge, Totp.code(SECRET, now()), headers);
    assertThat(answer).containsKey("proof");
    return (String) answer.get("proof");
  }
}
