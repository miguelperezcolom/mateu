package io.mateu.explorer.examples.components.text;

import io.mateu.uidl.annotations.Text;
import io.mateu.uidl.annotations.Title;

/** A text field displays the caption without an input. */
@Title("Gallery 1")
public class DeclaredGalleryCaption {

  @Text
  public String caption = "Sunflowers";
}
