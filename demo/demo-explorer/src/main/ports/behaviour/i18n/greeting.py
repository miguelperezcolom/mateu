# Use the same catalogue keys for the title, required name and greeting button.
from typing import Annotated
from mateu_ui.uidl import Label, Message, Required, button, title, ui


@ui("i18n")
@title("${i18n.explorer.i18n.title}")
class Greeting:
    name: Annotated[str, Required(), Label("${i18n.explorer.i18n.name}")] = ""

    @button("${i18n.explorer.i18n.greet}")
    def greet(self):
        return Message("👋 " + self.name)
