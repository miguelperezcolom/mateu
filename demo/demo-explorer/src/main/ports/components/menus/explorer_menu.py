# The menu links to two visualisation entries in the Explorer.
from mateu_ui.uidl import ComponentTreeSupplier, ui
from mateu_ui.uidl.components import MenuBar, MenuEntry


@ui("explorer-menu")
class ExplorerMenu(ComponentTreeSupplier):
    def component(self):
        return MenuBar(options=(
            MenuEntry(label="Calendar", path="/components/visualisation/calendar"),
            MenuEntry(label="Gantt", path="/components/visualisation/gantt"),
        ))
