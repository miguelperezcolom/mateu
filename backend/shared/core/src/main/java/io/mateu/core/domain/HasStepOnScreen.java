package io.mateu.core.domain;

/** A screen that shows the fields of another object, its step, as its own: a wizard. */
public interface HasStepOnScreen {

  /** The step on screen, or null when there is none built. */
  Object stepOnScreen();
}
