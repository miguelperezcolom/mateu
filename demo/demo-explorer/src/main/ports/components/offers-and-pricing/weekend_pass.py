# An offer can display a price without a purchase action.
from mateu_ui.uidl import ComponentTreeSupplier, ui
from mateu_ui.uidl.components import OfferCard


@ui("weekend-pass")
class WeekendPass(ComponentTreeSupplier):
    def component(self):
        return OfferCard(
            title="Weekend pass", subtitle="Two museums", price_label="€ 24",
        )
