package io.mateu.explorer.examples.components.matrixgrid;

import io.mateu.uidl.data.MatrixCell;
import io.mateu.uidl.data.MatrixColumn;
import io.mateu.uidl.data.MatrixGrid;
import io.mateu.uidl.data.MatrixRow;
import io.mateu.uidl.data.MatrixSection;
import io.mateu.uidl.fluent.Component;
import io.mateu.uidl.interfaces.ComponentTreeSupplier;
import io.mateu.uidl.interfaces.HttpRequest;
import java.util.List;

/** Two cells follow the same order as the day columns. */
public class DeclaredDailySales implements ComponentTreeSupplier {

  @Override
  public Component component(HttpRequest request) {
    return MatrixGrid.builder()
        .columns(List.of(new MatrixColumn("mon", "Mon"), new MatrixColumn("tue", "Tue")))
        .sections(List.of(new MatrixSection("tickets", "Tickets", false, List.of(
            new MatrixRow("sold", "Sold",
                List.of(new MatrixCell("120", null, false), new MatrixCell("95", null, false)),
                false, false)))))
        .build();
  }
}
