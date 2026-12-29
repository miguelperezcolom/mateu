// A text field displays the caption without an input.
import { textField, title, ui } from "@mateu-io/server";

@ui("gallery-caption")
@title("Gallery 1")
export class GalleryCaption {
  @textField({ container: "p" }) caption = "Sunflowers";
}
