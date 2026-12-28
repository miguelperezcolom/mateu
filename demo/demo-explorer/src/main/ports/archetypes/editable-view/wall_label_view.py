# Edit the wall label and keep the last saved copy in memory.
from dataclasses import dataclass, replace
from typing import Annotated
from mateu_ui.uidl import AutoEditableView, Required, ui


@dataclass
class WallLabel:
    title: Annotated[str, Required()] = "Water Lilies"
    artist: str = "Claude Monet, 1906"
    text: str = "The horizon has gone: only water, reflected sky and the flowers remain."


stored = WallLabel()


@ui("editable-view")
class WallLabelView(AutoEditableView[WallLabel]):
    def load(self) -> WallLabel:
        return replace(stored)

    def persist(self, label: WallLabel):
        global stored
        stored = replace(label)
