package io.mateu.core.domain;

import static org.assertj.core.api.Assertions.assertThat;

import io.mateu.dtos.RunActionRqDto;
import java.util.Map;
import org.junit.jupiter.api.Test;

class RequestOverrideTest {

  /** An adapter that answers its base url itself and leaves the rest to the interface. */
  static class Adapter extends io.mateu.core.testutil.FakeHttpRequest {
    @Override
    public String getBaseUrl() {
      return "adapter's";
    }

    Adapter() {
      super(with("posted"));
    }
  }

  private static RunActionRqDto with(String value) {
    return RunActionRqDto.builder()
        .componentState(Map.of("a", value))
        .parameters(Map.of("p", value))
        .build();
  }

  @Test
  void theLastNarrowingIsTheOneTheHelpersRead() {
    var once = RequestOverride.withRunActionRq(new Adapter(), with("first"));
    var twice = RequestOverride.withRunActionRq(once, with("second"));
    var aside = RequestOverride.withRunActionRq(RequestOverride.apart(once), with("third"));

    assertThat(once.runActionRq().componentState()).containsEntry("a", "first");
    assertThat(once.getString("a")).isEqualTo("first");
    assertThat(twice.runActionRq().componentState()).containsEntry("a", "second");
    assertThat(twice.getString("a")).isEqualTo("second");
    assertThat(aside.getString("a")).isEqualTo("third");
    // what the adapter says itself stays the adapter's, however many layers over it
    assertThat(twice.getBaseUrl()).isEqualTo("adapter's");
  }
}
