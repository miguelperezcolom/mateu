# Cycle through the eight planet routes declared in routes.yaml.
from mateu_ui.uidl import ComponentTreeSupplier, action, ui
from mateu_ui.uidl.components import Button, HorizontalLayout, MicroFrontend, VerticalLayout


@ui("route-scopes")
class RouteScopesIsland(ComponentTreeSupplier):
    planet_id: int = 1

    def component(self):
        return VerticalLayout(content=(
            HorizontalLayout(spacing=True, content=(
                Button(label="‹ Previous planet", action_id="previous"),
                Button(label="Next planet ›", action_id="next"),
            )),
            MicroFrontend(base_url="", route=f"/x/behaviour/route-scopes/planets/{self.planet_id}"),
        ))

    @action
    def previous(self):
        self.planet_id = 8 if self.planet_id <= 1 else self.planet_id - 1
        return self

    @action
    def next(self):
        self.planet_id = 1 if self.planet_id >= 8 else self.planet_id + 1
        return self
