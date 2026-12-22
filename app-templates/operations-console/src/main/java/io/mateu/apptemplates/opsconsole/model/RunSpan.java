package io.mateu.apptemplates.opsconsole.model;

/** A trace span of a run (child {@code runs/{id}/spans}); offsets are from the run's start. */
public record RunSpan(
    String id, String parentId, String name, String service, long startOffsetMs, long durationMs, SpanStatus status) {

  public enum SpanStatus {
    OK,
    ERROR
  }
}
