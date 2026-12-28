# The overline dates the offer and the subtitle explains when it applies.
from mateu_ui.uidl import ComponentTreeSupplier, ui
from mateu_ui.uidl.components import HeroSection


@ui("winter-offer")
class WinterOffer(ComponentTreeSupplier):
    def component(self):
        return HeroSection(
            overline="Winter 2026",
            title="Stay three nights, pay two",
            subtitle="Every weekend from December to February",
            centered=True,
        )
