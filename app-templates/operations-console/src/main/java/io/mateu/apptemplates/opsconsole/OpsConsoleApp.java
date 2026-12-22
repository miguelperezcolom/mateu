package io.mateu.apptemplates.opsconsole;

import io.mateu.apptemplates.common.home.GlobalSearchBridge;
import io.mateu.apptemplates.common.home.HomeDashboard;
import io.mateu.apptemplates.common.notifications.NotificationsBridge;
import io.mateu.apptemplates.common.notifications.NotificationsPage;
import io.mateu.apptemplates.opsconsole.tasks.TaskInbox;
import io.mateu.uidl.annotations.App;
import io.mateu.uidl.annotations.EyesOnly;
import io.mateu.uidl.annotations.Label;
import io.mateu.uidl.annotations.Menu;
import io.mateu.uidl.annotations.Title;
import io.mateu.uidl.annotations.UI;
import io.mateu.uidl.data.AppNotification;
import io.mateu.uidl.data.GlobalSearchResult;
import io.mateu.uidl.fluent.AppVariant;
import io.mateu.uidl.interfaces.GlobalSearchSupplier;
import io.mateu.uidl.interfaces.HomeRouteSupplier;
import io.mateu.uidl.interfaces.HttpRequest;
import io.mateu.uidl.interfaces.NotificationsSupplier;
import java.util.List;
import org.springframework.beans.factory.annotation.Autowired;

/**
 * The shell of the operations console: home, runtime (runs, incidents, alerts, bulk operations),
 * the task inbox, the catalogue (resources, schedules), metrics and administration; the bell, the
 * ⌘K search over runs, resources and incidents, the theme toggle and the user menu in the header.
 */
@UI("")
@Title("Lumen Ops")
@App(value = AppVariant.MENU_ON_LEFT, themeToggle = true)
public class OpsConsoleApp implements HomeRouteSupplier, NotificationsSupplier, GlobalSearchSupplier {

  @Autowired NotificationsBridge notificationsBridge;

  @Autowired GlobalSearchBridge searchBridge;

  @Menu HomeDashboard home;

  @Menu RuntimeMenu runtime;

  @Menu TaskInbox tasks;

  @Menu CatalogueMenu catalogue;

  @Menu MetricsDashboard metrics;

  @Menu
  @Label("Administration")
  @EyesOnly(roles = {"admin", "auditor"})
  AdminMenu admin;

  @Menu NotificationsPage notifications;

  @Override
  public String homeRoute() {
    return "home";
  }

  @Override
  public List<AppNotification> notifications(HttpRequest httpRequest) {
    return notificationsBridge.latest();
  }

  @Override
  public void markNotificationsRead(List<String> ids, HttpRequest httpRequest) {
    notificationsBridge.markRead(ids);
  }

  @Override
  public void dismissNotifications(List<String> ids, HttpRequest httpRequest) {
    notificationsBridge.dismiss(ids);
  }

  @Override
  public List<GlobalSearchResult> globalSearch(String searchText, HttpRequest httpRequest) {
    return searchBridge.search(searchText);
  }
}
