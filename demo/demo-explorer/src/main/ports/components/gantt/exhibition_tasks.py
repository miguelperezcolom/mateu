# The dates set the length of each bar and progress fills a percentage of it.
from datetime import date

from mateu_ui.uidl import ComponentTreeSupplier, ui
from mateu_ui.uidl.components import Gantt, GanttTask


@ui("exhibition-tasks")
class ExhibitionTasks(ComponentTreeSupplier):
    def component(self):
        return Gantt(tasks=(
            GanttTask(id="t1", title="Select the works",
                      start=date(2026, 10, 1), end=date(2026, 10, 20), progress=100),
            GanttTask(id="t2", title="Negotiate the loans",
                      start=date(2026, 10, 10), end=date(2026, 11, 15), progress=70),
        ))
