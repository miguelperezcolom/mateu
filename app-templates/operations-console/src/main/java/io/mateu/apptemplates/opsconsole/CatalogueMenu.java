package io.mateu.apptemplates.opsconsole;

import io.mateu.apptemplates.opsconsole.catalogue.Resources;
import io.mateu.apptemplates.opsconsole.catalogue.Schedules;
import io.mateu.uidl.annotations.Menu;

/** The «Catalogue» group: what can run, and when it runs by itself. */
public class CatalogueMenu {

  @Menu Resources resources;

  @Menu Schedules schedules;
}
