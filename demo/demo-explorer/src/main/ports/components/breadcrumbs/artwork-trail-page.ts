// The page header shows the route back to the home page.
import { breadcrumbs, title, ui } from "@mateu-io/server";

@ui("artwork-trail-page")
@title("Sunflowers")
@breadcrumbs(["Home", "/home"])
export class ArtworkTrailPage {
  room = "Room 12";
}
