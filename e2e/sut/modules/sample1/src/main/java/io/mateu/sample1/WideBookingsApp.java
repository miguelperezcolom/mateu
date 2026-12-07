package io.mateu.sample1;

import io.mateu.sample1.shell.ShellProbe;
import io.mateu.uidl.annotations.App;
import io.mateu.uidl.annotations.Menu;
import io.mateu.uidl.annotations.Title;
import io.mateu.uidl.annotations.UI;
import io.mateu.uidl.fluent.AppVariant;

/**
 * {@link WideMultiLineBookingsListing} inside a sidebar shell (the hamburger menu with the
 * drawer open), the way a back office shows it: the compact page must keep
 * a gutter against the menu, and its too-wide table must show that it scrolls sideways.
 */
@UI("/wide-bookings-app")
@Title("Wide bookings")
@App(AppVariant.HAMBURGER_MENU)
public class WideBookingsApp {

  @Menu WideMultiLineBookingsListing bookings;

  @Menu ShellProbe e2;

  @Menu ShellProbe e3;

  @Menu ShellProbe e4;

  @Menu ShellProbe e5;

  @Menu ShellProbe e6;

  @Menu ShellProbe e7;

  @Menu ShellProbe e8;
}
