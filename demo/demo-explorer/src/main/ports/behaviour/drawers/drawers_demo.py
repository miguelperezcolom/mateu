# Compare a maximizable drawer, a collapsible bottom drawer and modeless notes.
from mateu_ui.uidl.components import Drawer, DrawerPosition, DrawerSize, Text
from mateu_ui.uidl import button, title, ui


@ui("drawers")
@title("Drawers")
class DrawersDemo:
    note: str = ''

    @button("General drawer")
    def general_drawer(self) -> Drawer:
        return Drawer(header_title="Order ORD-1003", subtitle='Margaret Hamilton · Madrid', size=DrawerSize.m, maximizable=True,
                      content=Text(text="Status: Open · 9 items · 99.50 € · Placed on 2026-09-23"))

    @button("Bottom drawer")
    def bottom_drawer(self) -> Drawer:
        return Drawer(header_title="Activity log", position=DrawerPosition.bottom, collapsible=True,
                      content=Text(text="09:12 Order created · 09:40 Paid · 11:05 Picked"))

    @button("Modeless drawer")
    def modeless_drawer(self) -> Drawer:
        return Drawer(header_title="Side notes", size=DrawerSize.s, modeless=True,
                      content=Text(text="No backdrop: you can keep typing in the page behind."))
