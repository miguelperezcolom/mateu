package io.mateu.core.infra.declarative.orchestrators.crud;

import io.mateu.uidl.UserFacingException;

/** Nothing says what a record would have to be: it is not saved, and its user is told why. */
@io.mateu.uidl.annotations.Internal
public class NotSaved extends UserFacingException {

  public NotSaved(String message) {
    super(message);
  }

  public NotSaved(String title, String message) {
    super(title, message);
  }
}
