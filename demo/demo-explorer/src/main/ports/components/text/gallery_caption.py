# A text field displays the caption without an input.
from typing import Annotated

from mateu_ui.uidl import Text, title, ui


@ui("gallery-caption")
@title("Gallery 1")
class GalleryCaption:
    caption: Annotated[str, Text()] = "Sunflowers"
