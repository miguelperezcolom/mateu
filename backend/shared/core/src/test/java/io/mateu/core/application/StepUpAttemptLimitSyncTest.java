package io.mateu.core.application;

import static org.assertj.core.api.Assertions.assertThat;

import io.mateu.core.infra.security.stepup.StepUpVerifyActionRunner;
import io.mateu.core.testutil.TestIdentities;
import io.mateu.core.testutil.TestMateu;
import io.mateu.dtos.RunActionRqDto;
import io.mateu.dtos.StepUpChallengeDto;
import io.mateu.dtos.UICommandTypeDto;
import io.mateu.uidl.annotations.Action;
import io.mateu.uidl.annotations.StepUp;
import io.mateu.uidl.annotations.UI;
import io.mateu.uidl.interfaces.HttpRequest;
import io.mateu.uidl.security.CallerIdentity;
import io.mateu.uidl.security.StepUpProvider;
import java.util.List;
import java.util.Map;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicInteger;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;

/**
 * The limit on failed step-up confirmations holds for attempts made AT THE SAME TIME: the caller's
 * attempts are counted before the provider is asked, so a burst of parallel guesses gets {@value
 * StepUpVerifyActionRunner#MAX_FAILURES} answers from the provider, not one per request.
 */
class StepUpAttemptLimitSyncTest {

  static final int GUESSES = 24;
  static final AtomicInteger ASKED = new AtomicInteger();
  static final CountDownLatch ANSWER = new CountDownLatch(1);

  @SuppressWarnings("unused")
  @UI("/stepup-attempts")
  public static class Vault {
    @Action
    @StepUp(method = "slow")
    String open() {
      return "open";
    }
  }

  static TestMateu mateu;

  @BeforeAll
  static void boot() {
    // a provider that takes its time (an SMS gateway, a directory): every guess that reaches it
    // waits for the answer, as parallel requests do
    StepUpProvider slow =
        new StepUpProvider() {
          @Override
          public String method() {
            return "slow";
          }

          @Override
          public boolean verify(String response, CallerIdentity caller, HttpRequest httpRequest) {
            ASKED.incrementAndGet();
            try {
              ANSWER.await(5, TimeUnit.SECONDS);
            } catch (InterruptedException e) {
              Thread.currentThread().interrupt();
            }
            return false;
          }
        };
    mateu = TestMateu.withUisAndBeans(List.of(slow), Vault.class);
  }

  @AfterAll
  static void shutdown() {
    mateu.close();
  }

  @Test
  void parallelGuessesShareTheCallersAttempts() throws Exception {
    var headers = TestIdentities.headersWithRoles("u-burst");
    var held =
        mateu.run(
            RunActionRqDto.builder()
                .route("/stepup-attempts")
                .actionId("open")
                .serverSideType(Vault.class.getName())
                .initiatorComponentId("cmp-1")
                .componentState(Map.of())
                .build(),
            headers);
    var challenge =
        held.commands().stream()
            .filter(c -> c.type() == UICommandTypeDto.StepUpRequired)
            .map(c -> (StepUpChallengeDto) c.data())
            .findFirst()
            .orElseThrow();
    var pool = Executors.newFixedThreadPool(GUESSES);
    try {
      var done = new CountDownLatch(GUESSES);
      for (int i = 0; i < GUESSES; i++) {
        var guess = String.format("%06d", i);
        pool.submit(
            () -> {
              try {
                mateu.run(
                    RunActionRqDto.builder()
                        .route("/stepup-attempts")
                        .actionId(StepUpVerifyActionRunner.ACTION_ID)
                        .serverSideType(Vault.class.getName())
                        .parameters(Map.of("challenge", challenge.challenge(), "response", guess))
                        .build(),
                    headers);
              } finally {
                done.countDown();
              }
            });
      }
      // every guess is in: either waiting at the provider, or already refused
      long deadline = System.currentTimeMillis() + 3_000;
      while (System.currentTimeMillis() < deadline
          && ASKED.get() + (GUESSES - done.getCount()) < GUESSES) {
        Thread.sleep(20);
      }
      ANSWER.countDown();
      assertThat(done.await(10, TimeUnit.SECONDS)).isTrue();
      assertThat(ASKED.get()).isLessThanOrEqualTo(StepUpVerifyActionRunner.MAX_FAILURES);
    } finally {
      ANSWER.countDown();
      pool.shutdownNow();
    }
  }
}
