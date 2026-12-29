# Reject admin and let the visitor skip interests.
from typing import Annotated
from mateu_ui.uidl import (
    PlainText, Required, Step, Wizard, title, ui, wizard_completion_action, wizard_progress, Message, MessageVariant,
)


@ui("skippable-steps")
@title("Sign up")
@wizard_progress("bar")
class SignupWizard(Wizard):
    user_name: Annotated[str, Step(1), Required()] = ''
    topics: Annotated[str, Step(2), Required()] = ''
    accept_terms: Annotated[bool, Step(3)] = True
    message: Annotated[str, Step(4), PlainText()] = ''

    def step_title(self, n):
        return ["Account", "Interests", "Finish", "Welcome"][n - 1]

    def step_skippable(self, n):
        return n == 2

    def before_step_navigate(self, from_step, to_step):
        if from_step == 1 and self.user_name.lower() == "admin":
            return Message("'admin' is reserved — pick another user name", MessageVariant.ERROR)

    @wizard_completion_action("Create account", available_from_step=3)
    def create(self):
        self.message = "Welcome aboard!"
