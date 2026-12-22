package io.mateu.apptemplates.opsconsole.model;

import io.mateu.apptemplates.opsconsole.catalogue.ResourceOptions;
import io.mateu.uidl.annotations.Label;
import io.mateu.uidl.annotations.Lookup;
import io.mateu.uidl.annotations.ReadOnly;
import io.mateu.uidl.interfaces.Identifiable;
import jakarta.validation.constraints.NotEmpty;
import java.time.LocalDateTime;

/** When a resource runs by itself (contract resource {@code schedules}). */
public record Schedule(
    String id,
    @NotEmpty @Lookup(search = ResourceOptions.class, label = ResourceOptions.class) String resource,
    @NotEmpty @Label("Cron") String cron,
    @Label("Time zone") String timeZone,
    boolean enabled,
    @ReadOnly @Label("Next run") LocalDateTime nextRunAt,
    @ReadOnly @Label("Last run") LocalDateTime lastRunAt,
    @ReadOnly @Label("Last result") Run.RunStatus lastStatus)
    implements Identifiable {

  public Schedule withEnabled(boolean on) {
    return new Schedule(id, resource, cron, timeZone, on, on ? nextRunAt : null, lastRunAt, lastStatus);
  }

  public Schedule ranAt(LocalDateTime at) {
    return new Schedule(id, resource, cron, timeZone, enabled, nextRunAt, at, lastStatus);
  }

  @Override
  public String toString() {
    return cron == null ? "New schedule" : resource + " · " + cron;
  }
}
