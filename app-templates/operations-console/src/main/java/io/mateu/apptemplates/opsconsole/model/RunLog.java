package io.mateu.apptemplates.opsconsole.model;

import java.time.LocalDateTime;

/** A log line of a run (child {@code runs/{id}/logs}). */
public record RunLog(LocalDateTime at, Level level, String step, String message) {

  public enum Level {
    DEBUG,
    INFO,
    WARN,
    ERROR
  }
}
