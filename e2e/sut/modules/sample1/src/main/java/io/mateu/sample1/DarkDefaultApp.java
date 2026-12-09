package io.mateu.sample1;

import io.mateu.uidl.annotations.App;
import io.mateu.uidl.annotations.Menu;
import io.mateu.uidl.annotations.Title;
import io.mateu.uidl.annotations.UI;
import io.mateu.uidl.fluent.AppVariant;
import io.mateu.uidl.fluent.ColorScheme;

/**
 * An app that opens DARK whatever the device prefers ({@code @App(defaultColorScheme)}), until the
 * user flips the header's theme toggle — their choice then wins on every later visit.
 */
@UI("/dark-default-app")
@Title("Dark by default")
@App(value = AppVariant.MENU_ON_TOP, themeToggle = true, defaultColorScheme = ColorScheme.dark)
public class DarkDefaultApp {
  @Menu public String orders = "/quick-filters";
}
