# The action changes one number and refreshes the page.
from mateu_ui.uidl import title, toolbar, ui


@ui("guest-count")
@title("Visitors")
class GuestCount:
    count: int = 0

    @toolbar
    def arrive(self):
        self.count += 1
        return self
