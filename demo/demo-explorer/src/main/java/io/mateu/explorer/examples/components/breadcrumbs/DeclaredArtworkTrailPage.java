package io.mateu.explorer.examples.components.breadcrumbs;

import io.mateu.uidl.annotations.Breadcrumb;
import io.mateu.uidl.annotations.Breadcrumbs;
import io.mateu.uidl.annotations.Title;

/** The page header shows the route back to the home page. */
@Title("Sunflowers")
@Breadcrumbs({@Breadcrumb(label = "Home", url = "/home")})
public class DeclaredArtworkTrailPage {

  public String room = "Room 12";
}
