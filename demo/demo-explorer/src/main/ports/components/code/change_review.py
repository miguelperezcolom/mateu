# A change under review. A line's number opens a form under it (with Shift, for all the lines from the
# last one); the comments are kept in the page and sent together.
from dataclasses import dataclass, replace

from mateu_ui.core import RunActionRq
from mateu_ui.dtos import UICommand
from mateu_ui.uidl import ComponentTreeSupplier, Message, action, title, ui
from mateu_ui.uidl.components import (
    Button,
    Code,
    CodeNote,
    Comment,
    CommentThread,
    FormField,
    HorizontalLayout,
    Text,
    VerticalLayout,
)

BEFORE = """# Opening hours and prices of the museum.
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
"""

AFTER = """# Opening hours and prices of the museum.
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
"""


@dataclass
class Remark:
    line: int = 0
    end_line: int = 0
    side: str = "after"
    author: str = ""
    text: str = ""
    sent: bool = False


@ui("change-review")
@title("Review a change")
class ChangeReview(ComponentTreeSupplier):
    remarks: list[Remark] = [Remark(10, 10, "after", "Ana", "Is this for the whole year?", True)]
    line: int = 0  # the lines being commented on; 0: none
    end_line: int = 0
    side: str = "after"
    comment: str = ""

    def component(self):
        notes = [self._note(r, self._written(r, i)) for i, r in enumerate(self.remarks)]
        if self.line > 0:
            notes.append(CodeNote(line=self.line, end_line=self.end_line, side=self.side, content=self._form()))
        return VerticalLayout(
            spacing=True,
            full_width=True,
            content=(
                self._to_send(),
                Code(
                    id="review",
                    file_name="museum.yaml",
                    before=BEFORE,
                    code=AFTER,
                    side_by_side=True,
                    line_numbers=True,
                    line_action_id="comment_on",
                    notes=notes,
                    style="width: 100%;",
                ),
            ),
        )

    def _waiting(self) -> int:
        return sum(1 for r in self.remarks if not r.sent)

    def _to_send(self):
        """What is waiting to be sent, over the code."""
        waiting = self._waiting()
        if waiting == 0:
            content = (Text("Click a line's number to comment on it, and another with Shift for several."),)
        else:
            label = "Send 1 comment" if waiting == 1 else f"Send {waiting} comments"
            content = (
                Button(label=label, action_id="send", button_style="primary"),
                Text("Nobody else sees them until then."),
            )
        return HorizontalLayout(spacing=True, wrap=True, content=content)

    def _note(self, remark, content):
        return CodeNote(line=remark.line, end_line=remark.end_line, side=remark.side, content=content)

    def _written(self, remark, at):
        thread = CommentThread(comments=(
            Comment(author=remark.author, timestamp=None if remark.sent else "Not sent yet", text=remark.text),
        ))
        if remark.sent:
            return thread
        remove = Button(label="Remove", action_id="remove", parameters={"at": at}, button_style="tertiary")
        return VerticalLayout(full_width=True, content=(thread, remove))

    def _form(self):
        return VerticalLayout(full_width=True, spacing=True, content=(
            FormField(id="comment", field_id="comment", label="Comment", data_type="string", stereotype="textarea",
                      style="width: 100%;"),
            HorizontalLayout(spacing=True, content=(
                Button(label="Add to the review", action_id="add", button_style="primary"),
                Button(label="Cancel", action_id="cancel", button_style="tertiary"),
            )),
        ))

    @action()
    def comment_on(self, request: RunActionRq):
        parameters = request.parameters or {}
        self.line = int(parameters["_line"])
        self.end_line = int(parameters.get("_endLine") or self.line)
        self.side = parameters.get("_side") or "after"
        return [self, UICommand.focus("comment")]  # what was written in the form stays

    @action()
    def add(self):
        if not (self.comment or "").strip():
            return Message.invalid("comment", "Write the comment first")
        self.remarks = [*self.remarks, Remark(self.line, self.end_line, self.side, "You", self.comment.strip())]
        return self.cancel()

    @action()
    def cancel(self):
        self.line = 0
        self.end_line = 0
        self.comment = ""
        return self

    @action()
    def remove(self, request: RunActionRq):
        at = int((request.parameters or {})["at"])
        self.remarks = [r for i, r in enumerate(self.remarks) if i != at]
        return self

    @action()
    def send(self):
        sent = self._waiting()
        # here they would be saved, all at once
        self.remarks = [replace(r, sent=True) for r in self.remarks]
        return [self, Message.success("1 comment sent" if sent == 1 else f"{sent} comments sent")]
