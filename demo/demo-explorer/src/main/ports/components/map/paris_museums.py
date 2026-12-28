# The two markers use latitude and longitude in degrees.
from mateu_ui.uidl import ComponentTreeSupplier, ui
from mateu_ui.uidl.components import Map, MapMarker


@ui("paris-museums")
class ParisMuseums(ComponentTreeSupplier):
    def component(self):
        return Map(
            style="height: 22rem;",
            markers=(
                MapMarker(id="louvre", latitude=48.8606, longitude=2.3376, label="Louvre"),
                MapMarker(id="orsay", latitude=48.8600, longitude=2.3266, label="Musée d'Orsay"),
            ),
        )
