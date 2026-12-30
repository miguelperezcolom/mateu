# The fallback appears when the content service has no announcement.
from typing import Annotated

from mateu_ui.uidl import ContentSlot, title, ui


@ui("museum-hours")
@title("Opening hours")
class MuseumHours:
    hours: Annotated[str, ContentSlot(key="museum.visit.hours", fallback="Open until 18:00")] = ""
