package io.mateu;

import static org.hamcrest.MatcherAssert.assertThat;
import static org.hamcrest.Matchers.is;

import io.mateu.core.application.security.MateuForbiddenException;
import org.junit.jupiter.api.Test;
import reactor.core.publisher.Flux;

class MicronautSseTest {

  @Test
  void aRefusalSaysWhetherItsUserHasToSignIn() throws Throwable {
    var signIn = MateuForbiddenException.untilSignedIn("nobody");
    var refused = new MateuForbiddenException("not theirs");

    assertThat(statusOf(() -> Flux.error(signIn)), is(401));
    assertThat(statusOf(() -> Flux.error(new IllegalStateException(signIn))), is(401));
    assertThat(
        statusOf(
            () -> {
              throw signIn;
            }),
        is(401));
    assertThat(statusOf(() -> Flux.error(refused)), is(403));
    assertThat(
        statusOf(
            () -> {
              throw refused;
            }),
        is(403));
  }

  private static int statusOf(MicronautSse.Run run) throws Throwable {
    return MicronautSse.stream(run).block().code();
  }
}
