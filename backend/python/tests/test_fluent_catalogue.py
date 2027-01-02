"""Every component of the catalogue can be written in code: the fluent classes and the catalogue say the same."""

import json
from pathlib import Path

import mateu_ui.uidl.components as components

# what a definition file names but no screen builds as a component of its own; and what Python writes
# another way: an app is a class with @app, a listing a Listing view (or ListingComponent, as data)
NOT_FLUENT = {"AppData", "AppState", "ButtonGroup", "CustomField", "Data", "FormRow", "FutureComponent", "KPI",
              "Partial", "State", "AppShell", "Listing"}
CATALOGUE = Path(components.__file__).parent.parent / "core" / "authoring" / "resources" / "uidl-catalog.json"


def test_the_fluent_components_cover_the_catalogue():
    names = [c["type"] for c in json.loads(CATALOGUE.read_text())["components"]]
    assert [n for n in names if n not in NOT_FLUENT and not isinstance(getattr(components, n, None), type)] == []
