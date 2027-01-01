package io.mateu.explorer.examples.components.code;

import io.mateu.uidl.annotations.Action;
import io.mateu.uidl.annotations.Title;
import io.mateu.uidl.data.Code;
import io.mateu.uidl.data.Message;
import io.mateu.uidl.fluent.Component;
import io.mateu.uidl.interfaces.HttpRequest;

/**
 * A file as it is written, in colour and with its line numbers, and below it what changed from the
 * version before. A line's number runs {@code lineActionId} with the line in {@code _line}.
 */
@Title("Ticket rules")
public class TicketRules {

  Component file =
      Code.builder()
          .id("file")
          .fileName("rules/tickets.py")
          .code(
              """
              # Children under six come in free.
              def price(age: int, member: bool) -> float:
                  if age < 6 or member:
                      return 0.0
                  return 9.5 if age < 18 else 19.0
              """)
          .lineNumbers(true)
          .lineActionId("comment")
          .build();

  Component change =
      Code.builder()
          .id("change")
          .fileName("rooms.yaml")
          .before("room: Klimt\ncapacity: 40\nguide: Ana\n")
          .code("room: Klimt\ncapacity: 55\nguide: Ana\naudio: true\n")
          .build();

  @Action
  public Message comment(HttpRequest httpRequest) {
    return Message.success("Line " + httpRequest.runActionRq().parameters().get("_line"));
  }
}
