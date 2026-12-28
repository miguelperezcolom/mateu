# The client skips this action unless the host has explicitly enabled RunJS.
from mateu_ui.uidl import action_options, button, title, ui


@ui("run-js")
@title("RunJS")
class RunJsDemo:
    note: str = "untouched"

    @button("Change the note with JS")
    @action_options(js="state.note = 'changed by RunJS'")
    def change_note(self):
        pass
