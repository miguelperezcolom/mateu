# One row contains two board items.
from mateu_ui.uidl import ComponentTreeSupplier, ui
from mateu_ui.uidl.components import BoardLayout, BoardLayoutRow, BoardLayoutItem, Text


@ui("museum-board")
class MuseumBoard(ComponentTreeSupplier):
    def component(self):
        return BoardLayout(
            rows=(BoardLayoutRow(content=(
                BoardLayoutItem(content=Text(text="Admissions"), board_cols=1),
                BoardLayoutItem(content=Text(text="Loans"), board_cols=1),
            )),),
        )
