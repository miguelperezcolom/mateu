# The three fields keep HTML, Markdown and HTML source respectively.
from typing import Annotated
from mateu_ui.uidl import Message, MessageVariant, Stereotype, button, title, ui


@ui("article")
@title("Article")
class ArticleEditor:
    body: Annotated[str, Stereotype("richText")] = "<p>Rooms with a <strong>sea view</strong> are booked first.</p>"
    summary: Annotated[str, Stereotype("markdown")] = "**Two** nights, *half board*.\n\n- airport transfer\n- late check-out"
    footer: Annotated[str, Stereotype("html")] = "<em>Prices include VAT.</em>"

    @button()
    def save(self):
        return Message("Body as stored: " + self.body, MessageVariant.SUCCESS)
