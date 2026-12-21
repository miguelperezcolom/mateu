package io.mateu.sample1.shell;

import io.mateu.sample1.pages.BoardLayout;
import io.mateu.sample1.pages.RecordLayout;
import io.mateu.uidl.annotations.App;
import io.mateu.uidl.annotations.Menu;
import io.mateu.uidl.annotations.Title;
import io.mateu.uidl.annotations.UI;
import io.mateu.uidl.fluent.AppVariant;

/** A menu drawn as tabs, wider than a phone (e2e/tests/journeys/record-layout.spec.ts). */
@UI("/layout/app")
@App(value = AppVariant.TABS, themeToggle = true, densityToggle = true)
@Title("Tabs menu")
public class TabsMenuApp {

  @Menu RecordLayout bookings;
  @Menu BoardLayout quotes;
  @Menu RecordLayout contracts;
  @Menu BoardLayout allotments;
  @Menu RecordLayout stopSales;
  @Menu BoardLayout transfers;
}
