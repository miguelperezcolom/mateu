# Use an assertive announcement only when speech must be interrupted.
from mateu_ui.uidl import Announce, Message, MessageVariant, button, title, ui


@ui("live-regions")
@title("Announcements")
class Announcements:
    @button()
    def announce_saved(self):
        return Announce("Three records were archived")

    @button()
    def announce_urgent(self):
        return Announce("The connection to the payment service was lost", assertive=True)

    @button()
    def show_an_error(self):
        return Message("The export failed: the disk is full", MessageVariant.ERROR)
