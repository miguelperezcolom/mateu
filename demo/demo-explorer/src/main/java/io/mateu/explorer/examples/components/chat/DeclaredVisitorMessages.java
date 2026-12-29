package io.mateu.explorer.examples.components.chat;

import io.mateu.uidl.data.MessageList;
import io.mateu.uidl.data.MessageListItem;
import io.mateu.uidl.fluent.Component;
import io.mateu.uidl.interfaces.ComponentTreeSupplier;
import io.mateu.uidl.interfaces.HttpRequest;
import java.util.List;

/** Each message pairs a visitor name with the text they wrote. */
public class DeclaredVisitorMessages implements ComponentTreeSupplier {

  @Override
  public Component component(HttpRequest request) {
    return MessageList.builder()
        .items(List.of(new MessageListItem("Wonderful tour!", "Ada"),
            new MessageListItem("Thank you!", "Sam")))
        .build();
  }
}
