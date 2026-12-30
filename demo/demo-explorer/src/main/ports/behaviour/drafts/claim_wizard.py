# Capture trip costs and review an expense claim before sending it.
from typing import Annotated
from mateu_ui.uidl import (
    Draftable, Message, PlainText, Required, Step, Wizard, title, ui, wizard_completion_action,
)

draft = None


@ui("drafts")
@title("Expense claim")
class ClaimWizard(Wizard, Draftable):
    purpose: Annotated[str, Step(1), Required()] = ""
    hotel: Annotated[float, Step(2)] = 0.0
    travel: Annotated[float, Step(2)] = 0.0
    comments: Annotated[str, Step(3)] = ""
    message: Annotated[str, Step(4), PlainText()] = ""

    def step_title(self, n):
        return ["Trip", "Costs", "Review", "Sent"][n - 1]

    def save_draft(self):
        global draft
        step = 3 if self.comments else 2 if self.hotel or self.travel else 1
        draft = (self.purpose, self.hotel, self.travel, self.comments, step)
        return Message(f"Draft saved on step '{self.step_title(step)}'")

    def resume_step(self):
        if draft:
            self.purpose, self.hotel, self.travel, self.comments, step = draft
            return step

    def close_draft(self):
        return "/drafts"

    @wizard_completion_action("Send claim", available_from_step=3)
    def send(self):
        global draft
        draft = None
        self.message = "Claim sent."
