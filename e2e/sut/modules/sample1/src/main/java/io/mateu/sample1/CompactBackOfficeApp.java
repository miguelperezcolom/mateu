package io.mateu.sample1;

import io.mateu.uidl.annotations.App;
import io.mateu.uidl.annotations.Density;
import io.mateu.uidl.annotations.Menu;
import io.mateu.uidl.annotations.UI;

/**
 * Wave 1 §1: an app that is COMPACT everywhere (shell, forms, listings) and offers the user the
 * "Compact view" switch to go back to the ordinary density.
 */
@UI("/compact-app")
@App(density = Density.COMPACT, densityToggle = true)
public class CompactBackOfficeApp {

  @Menu OrderLinesListing orders;

  @Menu MultiLineBookingsListing bookings;
}
