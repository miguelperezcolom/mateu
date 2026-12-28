# Each value in the series belongs to the label at the same position.
from mateu_ui.uidl import ComponentTreeSupplier, ui
from mateu_ui.uidl.components import Chart, ChartData, ChartDataset


@ui("weekly-visits")
class WeeklyVisits(ComponentTreeSupplier):
    def component(self):
        return Chart(
            chart_type="bar",
            chart_data=ChartData(
                labels=("Mon", "Tue", "Wed"),
                datasets=(ChartDataset(label="Visitors", data=(120, 165, 140)),),
            ),
        )
