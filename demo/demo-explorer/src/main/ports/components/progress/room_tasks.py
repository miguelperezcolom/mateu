# The scale counts completed tasks out of three.
from mateu_ui.uidl import ComponentTreeSupplier, ui
from mateu_ui.uidl.components import ProgressBar


@ui("room-tasks")
class RoomTasks(ComponentTreeSupplier):
    def component(self):
        return ProgressBar(min=0, max=3, value=2, text="2 of 3 tasks done")
