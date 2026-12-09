package io.mateu.sample1.app.pagewidth;

import io.mateu.uidl.annotations.App;
import io.mateu.uidl.annotations.Menu;
import io.mateu.uidl.annotations.PageWidthStyle;
import io.mateu.uidl.annotations.Title;
import io.mateu.uidl.annotations.UI;
import io.mateu.uidl.fluent.AppVariant;

/**
 * The same shell with an app-wide page width ({@code @App(pageWidth = FULL_WIDTH)}): the record
 * page is as wide as the listing — no jump between list and record — and its form drops the 900px
 * reading column. Backs page-width.spec.ts.
 */
@UI("/record-shell-wide")
@Title("Wide record shell")
@App(value = AppVariant.MENU_ON_TOP, pageWidth = PageWidthStyle.FULL_WIDTH)
public class WideRecordShellApp {

  @Menu RecordTasks tasks;
}
