package io.mateu.core.application.security;

import static org.assertj.core.api.Assertions.assertThat;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.dataformat.yaml.YAMLFactory;
import java.util.Set;
import org.junit.jupiter.api.Test;

/** A lock on what is opened or run closes it, and the file that has one is said at startup. */
class ClosingLocksTest {

  private static Set<String> in(String yaml) throws Exception {
    return ClosingLocks.in(new ObjectMapper(new YAMLFactory()).readTree(yaml), null);
  }

  @Test
  void onARouteAUiOrAnAction() throws Exception {
    assertThat(in("type: Routes\nroutes:\n  - {route: p, readOnlyUnless: boss}\n"))
        .containsExactly("readOnlyUnless");
    assertThat(in("routes:\n  - {route: p, children: [{route: q, disabledUnless: boss}]}\n"))
        .containsExactly("disabledUnless");
    assertThat(in("type: UI\nreadOnlyUnless: boss\nroutes: [r.yaml]\n"))
        .containsExactly("readOnlyUnless");
    assertThat(in("layout: {type: Text, text: hi}\nactions:\n  - {id: go, disabledUnless: boss}\n"))
        .containsExactly("disabledUnless");
  }

  @Test
  void notOnAPageNorWithAccess() throws Exception {
    assertThat(in("layout:\n  type: VerticalLayout\n  readOnlyUnless: boss\n  content: []\n"))
        .isEmpty();
    assertThat(in("type: Routes\nroutes:\n  - {route: p, access: boss}\n")).isEmpty();
  }
}
