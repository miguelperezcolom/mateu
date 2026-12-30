# The mount declares two menu entries for the museum.
from mateu_ui.uidl import app, menu_item, ui


@ui("/collection")
class Collection:
    artwork: str = "Sunflowers"


@ui("/visitors")
class Visitors:
    count: int = 42


@ui("/museum-app")
@app("City Museum")
class MuseumApp:
    @menu_item("Collection")
    def collection(self) -> Collection:
        return Collection()

    @menu_item("Visitors")
    def visitors(self) -> Visitors:
        return Visitors()
