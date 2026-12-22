package io.mateu.apptemplates.opsconsole.catalogue;

import io.mateu.apptemplates.common.backend.Backend;
import io.mateu.apptemplates.common.backend.PortCrudStore;
import io.mateu.apptemplates.opsconsole.model.Schedule;
import io.mateu.core.infra.declarative.orchestrators.crud.AutoCrud;
import io.mateu.uidl.annotations.Label;
import io.mateu.uidl.annotations.ListToolbarButton;
import io.mateu.uidl.annotations.Title;
import io.mateu.uidl.annotations.Toolbar;
import io.mateu.uidl.annotations.ViewToolbarButton;
import io.mateu.uidl.data.ButtonStyle;
import io.mateu.uidl.data.Message;
import io.mateu.uidl.interfaces.CrudStore;
import java.util.List;
import java.util.Map;
import org.springframework.beans.factory.annotation.Autowired;

/** Schedules — when each resource runs by itself; run one now, switch them on and off. */
@Title("Schedules")
public class Schedules extends AutoCrud<Schedule> {

  @Autowired Backend backend;

  @Override
  public CrudStore<Schedule> store() {
    return new PortCrudStore<>(backend.port("schedules", Schedule.class));
  }

  @Override
  public boolean editInDrawer() {
    return true;
  }

  @ViewToolbarButton
  @Toolbar(buttonStyle = ButtonStyle.primary)
  @Label("Run now")
  public Message runNow(Schedule schedule) {
    return Message.success(backend.port("schedules", Schedule.class).act(schedule.id(), "run-now").message());
  }

  @ListToolbarButton
  @Toolbar(order = 10)
  @Label("Enable")
  public Message enableSelected(List<Schedule> selection) {
    return batch(selection, "enable", "enabled");
  }

  @ListToolbarButton
  @Toolbar(order = 11)
  @Label("Disable")
  public Message disableSelected(List<Schedule> selection) {
    return batch(selection, "disable", "disabled");
  }

  private Message batch(List<Schedule> selection, String action, String verb) {
    var result = backend.port("schedules", Schedule.class)
        .actOnSelection(selection.stream().map(Schedule::id).toList(), action, Map.of());
    return result.failed().isEmpty() ? Message.success(result.summary(verb)) : Message.warning(result.summary(verb));
  }
}
