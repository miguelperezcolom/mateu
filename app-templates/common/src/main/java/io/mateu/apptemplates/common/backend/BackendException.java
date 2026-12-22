package io.mateu.apptemplates.common.backend;

import io.mateu.uidl.UserFacingException;

/**
 * A refusal of the backend, with the HTTP status binding v1 answers it with. It is a {@link
 * UserFacingException}, so a screen shows its message as it is: write it for people.
 */
public class BackendException extends UserFacingException {

  private final int status;

  public BackendException(int status, String message) {
    super(message);
    this.status = status;
  }

  public int status() {
    return status;
  }

  public static BackendException notFound(String what) {
    return new BackendException(404, what + " does not exist");
  }

  public static BackendException forbidden(String what) {
    return new BackendException(403, "You may not " + what);
  }

  public static BackendException badRequest(String message) {
    return new BackendException(400, message);
  }

  public static BackendException conflict(String message) {
    return new BackendException(409, message);
  }
}
