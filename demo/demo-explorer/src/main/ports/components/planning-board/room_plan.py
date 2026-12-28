# The booking names its room by resource id.
from datetime import date

from mateu_ui.uidl import ComponentTreeSupplier, ui
from mateu_ui.uidl.components import PlanningBoard, PlanningResource, PlanningBlock


@ui("room-plan")
class RoomPlan(ComponentTreeSupplier):
    def component(self):
        return PlanningBoard(
            from_=date(2026, 11, 1), to=date(2026, 11, 7),
            resources=(PlanningResource(id="102", label="Room 102", group="Deluxe"),),
            blocks=(PlanningBlock(id="b1", resource_id="102", label="Ada",
                                  start=date(2026, 11, 2), end=date(2026, 11, 4)),),
        )
