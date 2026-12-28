package io.mateu.explorer.examples.components.taskqueue;

import io.mateu.uidl.data.QueueGroup;
import io.mateu.uidl.data.QueueItem;
import io.mateu.uidl.data.TaskQueue;
import io.mateu.uidl.fluent.Component;
import io.mateu.uidl.interfaces.ComponentTreeSupplier;
import io.mateu.uidl.interfaces.HttpRequest;
import java.util.List;

/** The selected task belongs to the Today group. */
public class DeclaredGalleryTasks implements ComponentTreeSupplier {

  @Override
  public Component component(HttpRequest request) {
    return TaskQueue.builder()
        .groups(List.of(new QueueGroup("Today", List.of(
            QueueItem.builder().id("1").title("Frame the print").selected(true).build(),
            QueueItem.builder().id("2").title("Check lighting").build()))))
        .build();
  }
}
