package io.mateu.apptemplates.common.backend;

/** What an item or collection action answers: a message for people and, maybe, the new record. */
public record ActionResult(String message, Object item) {

  public static ActionResult message(String message) {
    return new ActionResult(message, null);
  }
}
