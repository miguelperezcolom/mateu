package io.mateu.explorer.examples.components.gantt;

import io.mateu.uidl.data.Gantt;
import io.mateu.uidl.data.GanttTask;
import io.mateu.uidl.fluent.Component;
import io.mateu.uidl.interfaces.ComponentTreeSupplier;
import io.mateu.uidl.interfaces.HttpRequest;
import java.time.LocalDate;
import java.util.List;

/** The dates set the length of each bar and progress fills a percentage of it. */
public class DeclaredExhibitionTasks implements ComponentTreeSupplier {

  @Override
  public Component component(HttpRequest request) {
    return Gantt.builder()
        .tasks(List.of(
            new GanttTask("t1", "Select the works",
                LocalDate.of(2026, 10, 1), LocalDate.of(2026, 10, 20), 100, null),
            new GanttTask("t2", "Negotiate the loans",
                LocalDate.of(2026, 10, 10), LocalDate.of(2026, 11, 15), 70, null)))
        .build();
  }
}
