package io.mateu.explorer.examples.components.code;

import io.mateu.uidl.annotations.Action;
import io.mateu.uidl.annotations.Title;
import io.mateu.uidl.data.Button;
import io.mateu.uidl.data.ButtonSize;
import io.mateu.uidl.data.ButtonStyle;
import io.mateu.uidl.data.Code;
import io.mateu.uidl.data.CodeNote;
import io.mateu.uidl.data.Comment;
import io.mateu.uidl.data.CommentThread;
import io.mateu.uidl.data.FieldDataType;
import io.mateu.uidl.data.FieldStereotype;
import io.mateu.uidl.data.FormField;
import io.mateu.uidl.data.HorizontalLayout;
import io.mateu.uidl.data.Message;
import io.mateu.uidl.data.Text;
import io.mateu.uidl.data.UICommand;
import io.mateu.uidl.data.VerticalAlignment;
import io.mateu.uidl.data.VerticalLayout;
import io.mateu.uidl.fluent.Component;
import io.mateu.uidl.interfaces.ComponentTreeSupplier;
import io.mateu.uidl.interfaces.HttpRequest;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;

/**
 * A change under review. A line's number opens a form under it (with Shift, for all the lines from the
 * last one); the comments are kept in the page and sent together.
 */
@Title("Review a change")
public class ChangeReview implements ComponentTreeSupplier {

  public record Remark(int line, int endLine, String side, String author, String text, boolean sent) {}

  static final String BEFORE =
      """
      # Opening hours and prices of the museum.
      rooms:
        - name: Klimt
          capacity: 40
          guide: Ana
        - name: Schiele
          capacity: 25
      prices:
        adult: 19.0
        child: 9.5
        # Children under six come in free.
        free_until: 6
      cafe:
        opens: "10:00"
        closes: "18:00"
      """;

  static final String AFTER =
      """
      # Opening hours and prices of the museum.
      rooms:
        - name: Klimt
          capacity: 55
          guide: Ana
          audio: true
        - name: Schiele
          capacity: 25
      prices:
        adult: 21.0
        child: 9.5
        # Children under six come in free.
        free_until: 6
      cafe:
        opens: "10:00"
        closes: "18:00"
      """;

  public List<Remark> remarks =
      new ArrayList<>(List.of(new Remark(10, 10, "after", "Ana", "Is this for the whole year?", true)));

  /** The lines being commented on; 0: none. */
  public int line;

  public int endLine;
  public String side = "after";
  public String comment = "";

  @Override
  public Component component(HttpRequest httpRequest) {
    var notes = new ArrayList<CodeNote>();
    for (int i = 0; i < remarks.size(); i++) {
      var remark = remarks.get(i);
      notes.add(note(remark.line(), remark.endLine(), remark.side(), written(remark, i)));
    }
    if (line > 0) {
      notes.add(note(line, endLine, side, form()));
    }
    return VerticalLayout.builder()
        .spacing(true)
        .fullWidth(true)
        .content(
            List.of(
                toSend(),
                Code.builder()
                    .id("review")
                    .fileName("museum.yaml")
                    .before(BEFORE)
                    .code(AFTER)
                    .sideBySide(true)
                    .lineNumbers(true)
                    .lineActionId("commentOn")
                    .notes(notes)
                    .style("width: 100%;")
                    .build()))
        .build();
  }

  /** What is waiting to be sent, over the code. */
  private Component toSend() {
    long waiting = waiting();
    return HorizontalLayout.builder()
        .spacing(true)
        .wrap(true)
        .verticalAlignment(VerticalAlignment.CENTER)
        .content(
            waiting == 0
                ? List.of(
                    new Text("Click a line's number to comment on it, and another with Shift for several."))
                : List.of(
                    Button.builder()
                        .label(waiting == 1 ? "Send 1 comment" : "Send " + waiting + " comments")
                        .actionId("send")
                        .buttonStyle(ButtonStyle.primary)
                        .build(),
                    new Text("Nobody else sees them until then.")))
        .build();
  }

  private static CodeNote note(int line, int endLine, String side, Component content) {
    return CodeNote.builder().line(line).endLine(endLine).side(side).content(content).build();
  }

  private static Component written(Remark remark, int at) {
    var thread =
        CommentThread.builder()
            .comments(
                List.of(
                    Comment.builder()
                        .author(remark.author())
                        .timestamp(remark.sent() ? null : "Not sent yet")
                        .text(remark.text())
                        .build()))
            .build();
    return remark.sent()
        ? thread
        : VerticalLayout.builder()
            .fullWidth(true)
            .content(
                List.of(
                    thread,
                    Button.builder()
                        .label("Remove")
                        .actionId("remove")
                        .parameters(Map.of("at", at))
                        .buttonStyle(ButtonStyle.tertiary)
                        .size(ButtonSize.small)
                        .build()))
            .build();
  }

  private static Component form() {
    return VerticalLayout.builder()
        .fullWidth(true)
        .spacing(true)
        .content(
            List.of(
                FormField.builder()
                    .id("comment")
                    .label("Comment")
                    .dataType(FieldDataType.string)
                    .stereotype(FieldStereotype.textarea)
                    .style("width: 100%;")
                    .build(),
                HorizontalLayout.builder()
                    .spacing(true)
                    .content(
                        List.of(
                            Button.builder()
                                .label("Add to the review")
                                .actionId("add")
                                .buttonStyle(ButtonStyle.primary)
                                .build(),
                            Button.builder()
                                .label("Cancel")
                                .actionId("cancel")
                                .buttonStyle(ButtonStyle.tertiary)
                                .build()))
                    .build()))
        .build();
  }

  @Action
  public Object commentOn(HttpRequest httpRequest) {
    var parameters = httpRequest.runActionRq().parameters();
    line = ((Number) parameters.get("_line")).intValue();
    endLine = ((Number) parameters.get("_endLine")).intValue();
    side = (String) parameters.get("_side");
    return List.of(this, UICommand.focus("comment")); // what was written in the form stays
  }

  @Action
  public Object add() {
    if (comment == null || comment.isBlank()) {
      return Message.error("").withFieldError("comment", "Write the comment first");
    }
    remarks = new ArrayList<>(remarks);
    remarks.add(new Remark(line, endLine, side, "You", comment.strip(), false));
    return cancel();
  }

  @Action
  public Object cancel() {
    line = 0;
    endLine = 0;
    comment = "";
    return this;
  }

  @Action
  public Object remove(HttpRequest httpRequest) {
    remarks = new ArrayList<>(remarks);
    remarks.remove(((Number) httpRequest.runActionRq().parameters().get("at")).intValue());
    return this;
  }

  @Action
  public Object send() {
    long sent = waiting();
    // here they would be saved, all at once
    remarks =
        new ArrayList<>(
            remarks.stream()
                .map(r -> new Remark(r.line(), r.endLine(), r.side(), r.author(), r.text(), true))
                .toList());
    return List.of(this, Message.success(sent == 1 ? "1 comment sent" : sent + " comments sent"));
  }

  private long waiting() {
    return remarks.stream().filter(remark -> !remark.sent()).count();
  }
}
