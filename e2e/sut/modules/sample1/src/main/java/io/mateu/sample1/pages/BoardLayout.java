package io.mateu.sample1.pages;

import io.mateu.uidl.annotations.PageWidth;
import io.mateu.uidl.annotations.PageWidthStyle;
import io.mateu.uidl.annotations.Title;
import io.mateu.uidl.annotations.UI;
import io.mateu.uidl.data.Kanban;
import io.mateu.uidl.data.KanbanCard;
import io.mateu.uidl.data.KanbanColumn;
import io.mateu.uidl.fluent.Component;
import io.mateu.uidl.interfaces.ComponentTreeSupplier;
import io.mateu.uidl.interfaces.HttpRequest;
import java.util.List;
import java.util.stream.Stream;

/**
 * A board of six columns (e2e/tests/journeys/record-layout.spec.ts): they share the width of the
 * page, so all six are in sight.
 */
@UI("/layout/board")
@Title("Quotes board")
@PageWidth(PageWidthStyle.FULL_WIDTH)
public class BoardLayout implements ComponentTreeSupplier {

  @Override
  public Component component(HttpRequest httpRequest) {
    return Kanban.builder().columns(columns()).build();
  }

  private static List<KanbanColumn> columns() {
    return Stream.of("New", "Costing", "Sent", "Negotiating", "Won", "Lost")
        .map(
            title ->
                KanbanColumn.builder()
                    .id(title)
                    .title(title)
                    .cards(List.of(KanbanCard.builder().id(title + "1").title("Group").build()))
                    .build())
        .toList();
  }
}
