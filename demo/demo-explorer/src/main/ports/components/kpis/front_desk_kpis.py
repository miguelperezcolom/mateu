# Each field contributes one figure to the page header.
from typing import Annotated

from mateu_ui.uidl import kpi, title, ui


@ui("front-desk-kpis")
@title("Front desk")
class FrontDeskKpis:
    arrivals: Annotated[str, kpi("Arrivals")] = "42"
    in_house: Annotated[str, kpi("In house")] = "196 guests"
    room_revenue: Annotated[str, kpi("Room revenue")] = "€ 184,320"
