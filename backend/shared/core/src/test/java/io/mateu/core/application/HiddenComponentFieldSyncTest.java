package io.mateu.core.application;

import static org.assertj.core.api.Assertions.assertThat;

import io.mateu.core.testutil.TestMateu;
import io.mateu.uidl.annotations.Hidden;
import io.mateu.uidl.annotations.UI;
import io.mateu.uidl.data.Text;
import java.util.concurrent.Callable;
import org.junit.jupiter.api.Test;

/** A rule hides a field by its name, whatever the field holds: a component had no name to hide. */
class HiddenComponentFieldSyncTest {

  @UI("/holder")
  public static class Holder {
    public boolean show;

    @Hidden("!state.show")
    Callable<?> ruled = () -> new Text("ruled content");

    Callable<?> plain = () -> new Text("plain content");
  }

  @Test
  void aComponentWithARuleCarriesTheNameTheRuleSays() {
    var answer = String.valueOf(TestMateu.withUis(Holder.class).sync("/holder"));
    assertThat(answer).contains("id=ruled").doesNotContain("id=plain");
  }
}
