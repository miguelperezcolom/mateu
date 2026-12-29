# Tab to the button after following the skip link.
from mateu_ui.uidl import Message, button, title, ui


@ui("skip-link")
@title("Skip the menu")
class Landmarks:
    @button()
    def i_am_in_the_content(self):
        return Message("You reached the content")
