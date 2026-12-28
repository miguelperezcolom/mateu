# The director is the root and the curator reports to her.
from mateu_ui.uidl import ComponentTreeSupplier, ui
from mateu_ui.uidl.components import OrgChart, OrgNode


@ui("museum-staff")
class MuseumStaff(ComponentTreeSupplier):
    def component(self):
        return OrgChart(
            root=OrgNode(
                id="1", title="Ada", subtitle="Director",
                children=(OrgNode(id="2", title="Sam", subtitle="Curator"),),
            ),
        )
