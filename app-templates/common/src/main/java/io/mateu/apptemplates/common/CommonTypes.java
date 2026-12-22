package io.mateu.apptemplates.common;

import io.mateu.apptemplates.common.audit.AuditEvent;
import io.mateu.apptemplates.common.identity.Role;
import io.mateu.apptemplates.common.identity.Team;
import io.mateu.apptemplates.common.identity.User;
import io.mateu.apptemplates.common.notifications.Notification;
import io.mateu.apptemplates.common.settings.Setting;
import io.mateu.apptemplates.common.settings.SettingScope;
import java.util.LinkedHashMap;
import java.util.Map;

/** The Java record of each common-module resource, by contract name. */
public final class CommonTypes {

  private CommonTypes() {}

  public static Map<String, Class<?>> all() {
    var types = new LinkedHashMap<String, Class<?>>();
    types.put("users", User.class);
    types.put("roles", Role.class);
    types.put("teams", Team.class);
    types.put("setting-scopes", SettingScope.class);
    types.put("settings", Setting.class);
    types.put("audit-events", AuditEvent.class);
    types.put("notifications", Notification.class);
    return types;
  }

  /** The common types plus a template's own. */
  public static Map<String, Class<?>> with(Map<String, Class<?>> own) {
    var types = all();
    types.putAll(own);
    return types;
  }
}
