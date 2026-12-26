package io.mateu.core.application.runaction;

import static org.assertj.core.api.Assertions.assertThat;

import io.mateu.uidl.data.BoardLayout;
import io.mateu.uidl.data.Card;
import io.mateu.uidl.data.FoldoutLayout;
import io.mateu.uidl.data.LoadedPart;
import io.mateu.uidl.data.Scoreboard;
import io.mateu.uidl.data.TabLayout;
import io.mateu.uidl.data.VerticalLayout;
import io.mateu.uidl.fluent.Component;
import org.junit.jupiter.api.Test;

class LoadedNodesTest {

  private static Component read(String yaml) throws Exception {
    var mapper = YamlUidlMapperFactory.create();
    return mapper.treeToValue(LoadedNodes.wrapped(mapper.readTree(yaml)), Component.class);
  }

  @Test
  void aComponentWithALoadIsAPart() throws Exception {
    var part =
        (LoadedPart)
            read(
                """
                type: Card
                id: open
                load: {source: {url: /open}, into: [open], placeholder: {skeleton: 4}}
                """);
    assertThat(part.id()).isEqualTo("open");
    assertThat(part.content()).isInstanceOf(Card.class);
    assertThat(part.load().source().url()).isEqualTo("/open");
    assertThat(part.load().into()).containsExactly("open");
    assertThat(part.load().placeholder()).isEqualTo("skeleton");
    assertThat(part.load().placeholderCount()).isEqualTo(4);
  }

  @Test
  void aPartInsideAPartIsOneToo() throws Exception {
    var outer =
        (LoadedPart)
            read(
                """
                type: VerticalLayout
                load: {action: outer, into: [a]}
                content:
                  - {type: Card, id: b, load: {action: inner}}
                """);
    var inner = (LoadedPart) ((VerticalLayout) outer.content()).content().iterator().next();
    assertThat(inner.load().action()).isEqualTo("inner");
  }

  @Test
  void whatOnlyFitsInAListOfItsKindHoldsItsOwn() throws Exception {
    var tabs =
        (TabLayout)
            read("{type: TabLayout, tabs: [{type: Tab, label: A, load: {action: a, into: [x]}}]}");
    assertThat(tabs.tabs().iterator().next().load().action()).isEqualTo("a");
    var folds =
        (FoldoutLayout)
            read("{type: FoldoutLayout, panels: [{type: FoldoutPanel, id: p, load: {action: a}}]}");
    assertThat(folds.panels().get(0).load().action()).isEqualTo("a");
    var board =
        (Scoreboard) read("{type: Scoreboard, metrics: [{type: MetricCard, load: {action: a}}]}");
    assertThat(board.metrics().get(0).load().action()).isEqualTo("a");
  }

  @Test
  void whereNoPartFitsTheComponentIsStillDrawn() throws Exception {
    var board =
        (BoardLayout)
            read("{type: BoardLayout, rows: [{type: BoardLayoutRow, load: {action: a}}]}");
    assertThat(board.rows()).hasSize(1);
  }

  @Test
  void aTreeThatLoadsNothingIsLeftAsItIs() throws Exception {
    var tree = YamlUidlMapperFactory.create().readTree("{type: Card, id: load}");
    assertThat(LoadedNodes.wrapped(tree)).isSameAs(tree);
  }
}
