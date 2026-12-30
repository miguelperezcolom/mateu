# Offer a light or dark theme on the app header.
from mateu_ui.uidl import app, menu_item, ui, title, read_only


@ui("/sample")
@title("Dark or light")
@read_only
class Sample:
    name: str = "Ada Lovelace"
    role: str = "Analyst"


@ui("/theme-toggle")
@app("Theme toggle demo", theme_toggle=True)
class ThemeDemoApp:
    @menu_item("Sample")
    def sample(self) -> Sample:
        return Sample()
