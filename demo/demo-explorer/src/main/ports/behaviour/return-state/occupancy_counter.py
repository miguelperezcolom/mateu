# Count arrivals and departures and show the last check time.
from datetime import datetime
from typing import Annotated
from mateu_ui.uidl import PlainText, Section, button, title, ui


@ui("return-state")
@title("Occupancy")
class OccupancyCounter:
    guests: Annotated[int, Section("Guests in house")] = 140
    updated_at: Annotated[str, PlainText()] = ""
    receptionist: Annotated[str, Section("Shift")] = "Grace"

    @button("Arrival (+1)")
    def arrival(self):
        self.guests += 1
        return self

    @button("Departure (−1)")
    def departure(self):
        self.guests -= 1
        return self

    @button("Check time")
    def check(self):
        self.updated_at = datetime.now().strftime("%H:%M:%S")
        return self
