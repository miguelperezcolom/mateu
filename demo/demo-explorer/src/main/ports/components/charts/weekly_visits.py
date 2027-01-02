# Each value in the series belongs to the label at the same position.
from mateu_ui.core import RunActionRq
from mateu_ui.uidl import ComponentTreeSupplier, Message, action, ui
from mateu_ui.uidl.components import Chart, ChartData, ChartDataset


@ui("weekly-visits")
class WeeklyVisits(ComponentTreeSupplier):
    def component(self):
        return Chart(
            chart_type="bar",
            action_id="visits",
            chart_data=ChartData(
                labels=("Mon", "Tue", "Wed"),
                datasets=(ChartDataset(label="Visitors", data=(120, 165, 140)),),
            ),
        )

    # A bar was pressed: the chart says which one.
    @action
    def visits(self, request: RunActionRq) -> Message:
        bar = request.parameters or {}
        return Message.success(f"{bar.get('_label')}: {bar.get('_value')} visitors")
