package io.mateu.explorer.examples.components.boardanddashboardlayout;

import io.mateu.uidl.data.BoardLayout;
import io.mateu.uidl.data.BoardLayoutItem;
import io.mateu.uidl.data.BoardLayoutRow;
import io.mateu.uidl.data.Text;
import io.mateu.uidl.fluent.Component;
import io.mateu.uidl.interfaces.ComponentTreeSupplier;
import io.mateu.uidl.interfaces.HttpRequest;
import java.util.List;

/** One row contains two board items. */
public class DeclaredMuseumBoard implements ComponentTreeSupplier {

  @Override
  public Component component(HttpRequest request) {
    return BoardLayout.builder()
        .rows(List.of(BoardLayoutRow.builder().content(List.of(
            new BoardLayoutItem(new Text("Admissions"), 1),
            new BoardLayoutItem(new Text("Loans"), 1))).build()))
        .build();
  }
}
