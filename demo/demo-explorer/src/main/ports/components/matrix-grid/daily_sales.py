# Two cells follow the same order as the day columns.
from mateu_ui.uidl import ComponentTreeSupplier, ui
from mateu_ui.uidl.components import MatrixGrid, MatrixColumn, MatrixCell, MatrixSection, MatrixRow


@ui("daily-sales")
class DailySales(ComponentTreeSupplier):
    def component(self):
        return MatrixGrid(
            columns=(MatrixColumn(id="mon", label="Mon"), MatrixColumn(id="tue", label="Tue")),
            sections=(MatrixSection(
                id="tickets", title="Tickets",
                rows=(MatrixRow(id="sold", label="Sold",
                                cells=(MatrixCell(value="120"), MatrixCell(value="95"))),),
            ),),
        )
