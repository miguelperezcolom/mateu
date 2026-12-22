package io.mateu.apptemplates.opsconsole;

import io.mateu.apptemplates.opsconsole.runtime.AlertSearch;
import io.mateu.apptemplates.opsconsole.runtime.BulkOperations;
import io.mateu.apptemplates.opsconsole.runtime.IncidentSearch;
import io.mateu.apptemplates.opsconsole.runtime.RunSearch;
import io.mateu.uidl.annotations.Label;
import io.mateu.uidl.annotations.Menu;

/** The «Runtime» group: what is running and what went wrong. */
public class RuntimeMenu {

  @Menu RunSearch runs;

  @Menu IncidentSearch incidents;

  @Menu AlertSearch alerts;

  @Menu
  @Label("Bulk operations")
  BulkOperations bulk;
}
