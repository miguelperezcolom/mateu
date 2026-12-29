# The anchor date selects the month containing both events.
from datetime import date

from mateu_ui.uidl import ComponentTreeSupplier, ui
from mateu_ui.uidl.components import Calendar, CalendarEvent


@ui("museum-calendar")
class MuseumCalendar(ComponentTreeSupplier):
    def component(self):
        return Calendar(
            month=date(2026, 11, 1),
            events=(
                CalendarEvent(id="tour", title="Guided tour", date=date(2026, 11, 10)),
                CalendarEvent(id="gala", title="Patrons' gala", date=date(2026, 11, 21)),
            ),
        )
