package io.mateu.uidl.security;

import io.mateu.uidl.annotations.Experimental;

/** What the user types to confirm who they are: drives the field the renderer shows. */
@Experimental("Step-up authentication (3.0)")
public enum StepUpInput {
  /** A one-time code (numeric keypad, autocomplete one-time-code). */
  code,
  /** A password (masked). */
  password,
  /** Free text. */
  text
}
