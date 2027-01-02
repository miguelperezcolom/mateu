// A change under review. A line's number opens a form under it (with Shift, for all the lines from the
// last one); the comments are kept in the page and sent together.
import {
  action, type ActionRequest, Button, Code, type CodeNote, type Component, CommentThread, FormField, HorizontalLayout, Message, Text,
  title, UICommand, ui, VerticalLayout,
} from "@mateu-io/server";

const BEFORE =
  "# Opening hours and prices of the museum.\n" +
  "rooms:\n" +
  "  - name: Klimt\n" +
  "    capacity: 40\n" +
  "    guide: Ana\n" +
  "  - name: Schiele\n" +
  "    capacity: 25\n" +
  "prices:\n" +
  "  adult: 19.0\n" +
  "  child: 9.5\n" +
  "  # Children under six come in free.\n" +
  "  free_until: 6\n" +
  "cafe:\n" +
  "  opens: \"10:00\"\n" +
  "  closes: \"18:00\"\n";

const AFTER =
  "# Opening hours and prices of the museum.\n" +
  "rooms:\n" +
  "  - name: Klimt\n" +
  "    capacity: 55\n" +
  "    guide: Ana\n" +
  "    audio: true\n" +
  "  - name: Schiele\n" +
  "    capacity: 25\n" +
  "prices:\n" +
  "  adult: 21.0\n" +
  "  child: 9.5\n" +
  "  # Children under six come in free.\n" +
  "  free_until: 6\n" +
  "cafe:\n" +
  "  opens: \"10:00\"\n" +
  "  closes: \"18:00\"\n";

type Side = "before" | "after";

class Remark {
  constructor(
    public line = 0,
    public endLine = 0,
    public side: Side = "after",
    public author = "",
    public text = "",
    public sent = false,
  ) {}
}

@ui("change-review")
@title("Review a change")
export class ChangeReview {
  remarks: Remark[] = [new Remark(10, 10, "after", "Ana", "Is this for the whole year?", true)];
  line = 0; // the lines being commented on; 0: none
  endLine = 0;
  side: Side = "after";
  comment = "";

  component() {
    const notes: CodeNote[] = this.remarks.map((r, i) => ({ line: r.line, endLine: r.endLine, side: r.side, content: this.written(r, i) }));
    if (this.line > 0) notes.push({ line: this.line, endLine: this.endLine, side: this.side, content: this.form() });
    return new VerticalLayout({
      spacing: true,
      style: "width: 100%;",
      children: [
        this.toSend(),
        new Code({
          id: "review", fileName: "museum.yaml", before: BEFORE, code: AFTER, sideBySide: true, lineNumbers: true,
          lineActionId: "commentOn", notes, style: "width: 100%;",
        }),
      ],
    });
  }

  private waiting() {
    return this.remarks.filter((r) => !r.sent).length;
  }

  /** What is waiting to be sent, over the code. */
  private toSend(): Component {
    const waiting = this.waiting();
    const content = waiting === 0
      ? [new Text({ text: "Click a line's number to comment on it, and another with Shift for several." })]
      : [
        new Button({ label: waiting === 1 ? "Send 1 comment" : `Send ${waiting} comments`, actionId: "send", buttonStyle: "primary" }),
        new Text({ text: "Nobody else sees them until then." }),
      ];
    return new HorizontalLayout({ spacing: true, wrap: true, children: content });
  }

  private written(remark: Remark, at: number): Component {
    const thread = new CommentThread({
      comments: [{ author: remark.author, timestamp: remark.sent ? undefined : "Not sent yet", text: remark.text }],
    });
    if (remark.sent) return thread;
    const remove = new Button({ label: "Remove", actionId: "remove", parameters: { at }, buttonStyle: "tertiary", size: "small" });
    return new VerticalLayout({ children: [thread, remove] });
  }

  private form(): Component {
    return new VerticalLayout({
      spacing: true,
      children: [
        new FormField({ fieldId: "comment", label: "Comment", dataType: "string", stereotype: "textarea", style: "width: 100%;" }),
        new HorizontalLayout({
          spacing: true,
          children: [
            new Button({ label: "Add to the review", actionId: "add", buttonStyle: "primary" }),
            new Button({ label: "Cancel", actionId: "cancel", buttonStyle: "tertiary" }),
          ],
        }),
      ],
    });
  }

  @action()
  commentOn(request: ActionRequest) {
    const parameters = request.parameters;
    this.line = Number(parameters["_line"]);
    this.endLine = Number(parameters["_endLine"] ?? this.line);
    this.side = parameters["_side"] === "before" ? "before" : "after";
    return [this, UICommand.focus("comment")]; // what was written in the form stays
  }

  @action()
  add() {
    if (!this.comment?.trim()) return Message.invalid("comment", "Write the comment first");
    this.remarks = [...this.remarks, new Remark(this.line, this.endLine, this.side, "You", this.comment.trim())];
    return this.cancel();
  }

  @action()
  cancel() {
    this.line = 0;
    this.endLine = 0;
    this.comment = "";
    return this;
  }

  @action()
  remove(request: ActionRequest) {
    const at = Number(request.parameters["at"]);
    this.remarks = this.remarks.filter((_, i) => i !== at);
    return this;
  }

  @action()
  send() {
    const sent = this.waiting();
    // here they would be saved, all at once
    this.remarks = this.remarks.map((r) => new Remark(r.line, r.endLine, r.side, r.author, r.text, true));
    return [this, Message.success(sent === 1 ? "1 comment sent" : `${sent} comments sent`)];
  }
}
