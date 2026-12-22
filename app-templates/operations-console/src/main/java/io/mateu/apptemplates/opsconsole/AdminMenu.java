package io.mateu.apptemplates.opsconsole;

import io.mateu.apptemplates.common.audit.AuditLog;
import io.mateu.apptemplates.common.identity.Roles;
import io.mateu.apptemplates.common.identity.Teams;
import io.mateu.apptemplates.common.identity.Users;
import io.mateu.apptemplates.common.settings.SettingsPage;
import io.mateu.uidl.annotations.Label;
import io.mateu.uidl.annotations.Menu;

/** The «Administration» group: the common modules. */
public class AdminMenu {

  @Menu Users users;

  @Menu Roles roles;

  @Menu Teams teams;

  @Menu SettingsPage settings;

  @Menu
  @Label("Audit log")
  AuditLog audit;
}
