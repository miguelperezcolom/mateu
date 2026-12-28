# Each event has a stable id and a timestamp.
from mateu_ui.uidl import ComponentTreeSupplier, ui
from mateu_ui.uidl.components import Timeline, TimelineItem


@ui("booking-history")
class BookingHistory(ComponentTreeSupplier):
    def component(self):
        return Timeline(
            items=(
                TimelineItem(id="1", title="Booked", timestamp="08:40"),
                TimelineItem(id="2", title="Deposit paid", timestamp="09:10"),
            ),
        )
