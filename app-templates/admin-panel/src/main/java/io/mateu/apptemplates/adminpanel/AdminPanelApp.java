package io.mateu.apptemplates.adminpanel;

import io.mateu.apptemplates.adminpanel.apikeys.ApiKeys;
import io.mateu.apptemplates.adminpanel.flags.FeatureFlags;
import io.mateu.apptemplates.adminpanel.organization.AdminArea;
import io.mateu.apptemplates.common.audit.AuditLog;
import io.mateu.apptemplates.common.home.GlobalSearchBridge;
import io.mateu.apptemplates.common.home.HomeDashboard;
import io.mateu.apptemplates.common.notifications.NotificationsBridge;
import io.mateu.apptemplates.common.notifications.NotificationsPage;
import io.mateu.apptemplates.common.settings.SettingsPage;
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
 * The shell of the admin panel: a left menu (home, access, keys, flags, settings, audit,
 * notifications, organization) and a header with the notification bell, the ⌘K search over the
 * data, the theme toggle and the signed-in user's menu. The bell and the search read the backend
 * through the common bridges, so they work on sample data and on a real backend alike.
 */
@UI("")
@Title("Lumen Admin")
@App(value = AppVariant.MENU_ON_LEFT, themeToggle = true)
public class AdminPanelApp implements HomeRouteSupplier, NotificationsSupplier, GlobalSearchSupplier {

  @Autowired NotificationsBridge notificationsBridge;

  @Autowired GlobalSearchBridge searchBridge;

  @Menu HomeDashboard home;

  @Menu AccessMenu access;

  @Menu
  @Label("API keys")
  ApiKeys keys;

  @Menu
  @Label("Feature flags")
  FeatureFlags flags;

  @Menu SettingsPage settings;

  @Menu
  @EyesOnly(roles = {"admin", "auditor"})
  @Label("Audit log")
  AuditLog audit;

  @Menu NotificationsPage notifications;

  @Menu
  @EyesOnly(roles = "admin")
  AdminArea organization;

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
