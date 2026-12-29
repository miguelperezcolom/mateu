package io.mateu.explorer.examples.components.contentslot;

import io.mateu.uidl.annotations.ContentSlot;
import io.mateu.uidl.annotations.Title;

/** The fallback appears when the content service has no announcement. */
@Title("Opening hours")
public class DeclaredMuseumHours {

  @ContentSlot(key = "museum.visit.hours", fallback = "Open until 18:00")
  public String hours = "";
}
