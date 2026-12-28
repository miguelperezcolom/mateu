# The page header shows the route back to the home page.
from mateu_ui.uidl import breadcrumbs, title, ui


@ui("artwork-trail-page")
@title("Sunflowers")
@breadcrumbs(("Home", "/home"))
class ArtworkTrailPage:
    room: str = "Room 12"
