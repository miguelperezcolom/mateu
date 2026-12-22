package io.mateu.apptemplates.adminpanel;

import io.mateu.apptemplates.common.identity.Roles;
import io.mateu.apptemplates.common.identity.Teams;
import io.mateu.apptemplates.common.identity.Users;
import io.mateu.uidl.annotations.Menu;

/** The «Access» group of the menu: users, roles and teams (the common identity module). */
public class AccessMenu {

  @Menu Users users;

  @Menu Roles roles;

  @Menu Teams teams;
}
