package io.mateu.sample1.app.pagewidth;

import io.mateu.uidl.annotations.App;
import io.mateu.uidl.annotations.Menu;
import io.mateu.uidl.annotations.Title;
import io.mateu.uidl.annotations.UI;
import io.mateu.uidl.fluent.AppVariant;

/**
 * An app shell whose menu holds a crud: its record pages are where the page header must read like
 * the listing's (no separate, narrower band). The app declares no page width — the inference
 * decides (listing full, record fixed).
 */
@UI("/record-shell")
@Title("Record shell")
@App(AppVariant.MENU_ON_TOP)
public class RecordShellApp {

  @Menu RecordTasks tasks;
}
