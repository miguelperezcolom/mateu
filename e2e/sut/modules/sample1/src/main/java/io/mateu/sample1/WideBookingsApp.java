package io.mateu.sample1;

import io.mateu.sample1.shell.ShellProbe;
import io.mateu.uidl.annotations.App;
import io.mateu.uidl.annotations.Menu;
import io.mateu.uidl.annotations.UI;
import io.mateu.uidl.fluent.AppVariant;

/**
 * {@link WideMultiLineBookingsListing} inside a sidebar shell (the hamburger menu with the
 * drawer open), the way a back office shows it: the compact page must keep
 * a gutter against the menu, and its too-wide table must show that it scrolls sideways.
 */
@UI("/wide-bookings-app")
@App(AppVariant.HAMBURGER_MENU)
public class WideBookingsApp {

  @Menu WideMultiLineBookingsListing bookings;

  @Menu WideCustomersListing customers;

  @Menu ShellProbe e2;
}
