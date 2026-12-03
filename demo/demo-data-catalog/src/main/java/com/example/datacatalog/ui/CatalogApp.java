package com.example.datacatalog.ui;

import io.mateu.uidl.annotations.App;
import io.mateu.uidl.annotations.Menu;
import io.mateu.uidl.annotations.Title;
import io.mateu.uidl.annotations.UI;
import io.mateu.uidl.data.RouteLink;
import io.mateu.uidl.fluent.AppVariant;

/** The app shell: one top tab per area, like the contact-data tools of a marketing suite. */
@UI("")
@Title("Contact Data")
@App(AppVariant.MENU_ON_TOP)
public class CatalogApp {

  @Menu RouteLink dataDesigner = new RouteLink("/data-designer", "Data Designer");

  @Menu RouteLink allContacts = new RouteLink("/all-contacts", "All Contacts");

  @Menu RouteLink dataSources = new RouteLink("/data-sources", "Data Sources");

  @Menu RouteLink dataExtensions = new RouteLink("/data-extensions", "Data Extensions");

  @Menu RouteLink automations = new RouteLink("/automations", "Automations");

  @Menu RouteLink activities = new RouteLink("/activities", "Activities");

  @Menu RouteLink imports = new RouteLink("/imports", "Imports");

  @Menu RouteLink contactsConfiguration = new RouteLink("/contacts-configuration", "Contacts Configuration");
}
