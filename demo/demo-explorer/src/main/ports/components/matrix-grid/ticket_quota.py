# Keep the seven daily quotas in one text field between actions.
from datetime import date, timedelta

from mateu_ui.core import RunActionRq
from mateu_ui.uidl import ComponentTreeSupplier, Message, action, ui
from mateu_ui.uidl import components as fluent

FROM = date(2026, 11, 9)
SOLD = (120, 95, 140, 180, 210, 260, 240)


@ui("ticket-quota")
class TicketQuota(ComponentTreeSupplier):
    quota: str = "250,250,250,250,250,250,250"

    def component(self):
        days = [FROM + timedelta(days=i) for i in range(len(SOLD))]
        quotas = [int(value) for value in self.quota.split(",")]
        return fluent.MatrixGrid(
            row_header_label="Timed entry · 10:00",
            columns=tuple(fluent.MatrixColumn(id=d.isoformat(), label=str(d.day), group="November") for d in days),
            sections=(
                fluent.MatrixSection(id="tickets", title="Tickets", rows=(
                    fluent.MatrixRow(id="quota", label="Quota", editable=True,
                                     cells=tuple(fluent.MatrixCell.of(q) for q in quotas)),
                    fluent.MatrixRow(id="sold", label="Sold",
                                     cells=tuple(fluent.MatrixCell(str(s), link=True) for s in SOLD)),
                    fluent.MatrixRow(id="left", label="Left", emphasis=True,
                                     cells=tuple(fluent.MatrixCell.of(q - s) for q, s in zip(quotas, SOLD))),
                )),
            ),
            edit_action_id="quotaEdited",
            cell_action_id="cellClicked",
        )

    @action
    def quota_edited(self, request: RunActionRq):
        p = request.parameters or {}
        index = (date.fromisoformat(p["_columnId"]) - FROM).days
        quotas = self.quota.split(",")
        if not 0 <= index < len(quotas):
            return Message("Unknown day")
        quotas[index] = str(int(p["_value"]))
        self.quota = ",".join(quotas)
        return self

    @action
    def cell_clicked(self, request: RunActionRq) -> Message:
        p = request.parameters or {}
        return Message(f"{p['_value']} tickets sold on {p['_columnId']}")
