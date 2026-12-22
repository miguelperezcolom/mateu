package io.mateu.apptemplates.opsconsole;

import io.mateu.apptemplates.common.CommonTypes;
import io.mateu.apptemplates.opsconsole.model.Alert;
import io.mateu.apptemplates.opsconsole.model.BulkOperation;
import io.mateu.apptemplates.opsconsole.model.HumanTask;
import io.mateu.apptemplates.opsconsole.model.Incident;
import io.mateu.apptemplates.opsconsole.model.Resource;
import io.mateu.apptemplates.opsconsole.model.Run;
import io.mateu.apptemplates.opsconsole.model.RunLog;
import io.mateu.apptemplates.opsconsole.model.RunSpan;
import io.mateu.apptemplates.opsconsole.model.RunStep;
import io.mateu.apptemplates.opsconsole.model.RunVariable;
import io.mateu.apptemplates.opsconsole.model.Schedule;
import java.util.LinkedHashMap;
import java.util.Map;

/** The Java record of every resource (and run child) of the operations console's contract. */
public final class OpsConsoleTypes {

  private OpsConsoleTypes() {}

  public static Map<String, Class<?>> all() {
    var own = new LinkedHashMap<String, Class<?>>();
    own.put("resources", Resource.class);
    own.put("runs", Run.class);
    own.put("incidents", Incident.class);
    own.put("alerts", Alert.class);
    own.put("bulk-operations", BulkOperation.class);
    own.put("tasks", HumanTask.class);
    own.put("schedules", Schedule.class);
    return CommonTypes.with(own);
  }

  /** The children of {@code runs}, by child name. */
  public static Map<String, Class<?>> runChildren() {
    var children = new LinkedHashMap<String, Class<?>>();
    children.put("steps", RunStep.class);
    children.put("logs", RunLog.class);
    children.put("spans", RunSpan.class);
    children.put("variables", RunVariable.class);
    return children;
  }
}
