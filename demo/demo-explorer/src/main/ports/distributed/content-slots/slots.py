# The host supplies the news and tips or shows their fallbacks.
from typing import Annotated
from mateu_ui.uidl import ContentSlot, ReadOnly, title, ui


@ui("content-slots")
@title("Content slots")
class ContentSlots:
    screen: Annotated[str, ReadOnly()] = "A screen with two content slots"
    news: Annotated[str, ContentSlot(key="explorer.distributed.news", fallback="No news today (the content service did not answer)", timeout_ms=500)] = ""
    tips: Annotated[str, ContentSlot(key="explorer.distributed.tips", fallback="Tip: the content service is slow today — this is the slot's fallback", timeout_ms=500)] = ""
