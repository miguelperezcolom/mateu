package io.mateu.dtos;

import static org.junit.jupiter.api.Assertions.assertSame;

import java.util.List;
import org.junit.jupiter.api.Test;

/** A part that loads after the page keeps its {@code load} through every copy (3.4). */
class ClientSideComponentDtoLoadTest {

  private final LoadDto load =
      new LoadDto(null, "loadKpis", null, List.of("open"), null, null, null, null, null, null);

  private final ClientSideComponentDto part =
      new ClientSideComponentDto(null, "kpi", List.of(), null, null, null, null, load);

  @Test
  void copiesKeepTheLoad() {
    assertSame(load, ((ClientSideComponentDto) part.setStyle("a")).load());
    assertSame(load, ((ClientSideComponentDto) part.addStyle("b")).load());
    assertSame(load, ((ClientSideComponentDto) part.setSlot("header")).load());
    assertSame(load, ((ClientSideComponentDto) part.withChildren(List.of())).load());
  }
}
