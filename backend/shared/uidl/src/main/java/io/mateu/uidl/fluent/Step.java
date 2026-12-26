package io.mateu.uidl.fluent;

import io.mateu.uidl.data.UICommand;
import java.util.List;

/**
 * A single step of an action's flow — the behavior model.
 *
 * <p>An action is <em>a confirmable sequence of steps</em>. Each verb maps to an existing {@link
 * UICommand} ({@link #toCommand()}), so a flow built only from them runs on the wire every renderer
 * understands. Bounded on purpose: not a programming language, so it stays analyzable and
 * implementable in every interpreter — no loops, no parallel steps, nothing persistent.
 *
 * <p>Since 3.5 a flow can also <b>wait</b>: a {@link RunAction} with {@code onSuccess} / {@code
 * onError} waits for its action and goes on with one of them, and any step may carry a {@code when}
 * condition (the rules' expression language, read when the step's turn comes). Such a flow travels
 * as one {@code Flow} command; a renderer that does not know it does nothing, so it never runs a
 * success step after a failure nor a conditional step unconditionally. A condition is a
 * convenience, never access control: the server checks every action.
 */
public sealed interface Step
    permits Step.Navigate,
        Step.Emit,
        Step.CloseOverlay,
        Step.RunAction,
        Step.MarkClean,
        Step.MarkDirty {

  /**
   * Lowers this step to the wire command it produces (its {@code when} and branches travel in the
   * {@code Flow} command instead).
   */
  UICommand toCommand();

  /** The step's condition: it runs only if this expression is true when its turn comes. */
  default String when() {
    return null;
  }

  /** This step, run only if {@code expression} is true when its turn comes. */
  default Step when(String expression) {
    throw new UnsupportedOperationException(getClass().getName() + " takes no condition");
  }

  /** Whether this step, or one in its branches, waits or has a condition. */
  default boolean waits() {
    return when() != null && !when().isBlank();
  }

  /** Navigate to a route. A Navigate that runs ends the flow. */
  record Navigate(String route, String when) implements Step {
    public Navigate(String route) {
      this(route, null);
    }

    @Override
    public UICommand toCommand() {
      return UICommand.navigateTo(route);
    }

    @Override
    public Navigate when(String expression) {
      return new Navigate(route, expression);
    }
  }

  /**
   * Emit a named event on the app event bus (pub/sub — refinement R1), optionally with a payload.
   */
  record Emit(String event, Object payload, String when) implements Step {
    public Emit(String event) {
      this(event, null, null);
    }

    public Emit(String event, Object payload) {
      this(event, payload, null);
    }

    @Override
    public UICommand toCommand() {
      return payload == null
          ? UICommand.dispatchEvent(event)
          : UICommand.dispatchEvent(event, payload);
    }

    @Override
    public Emit when(String expression) {
      return new Emit(event, payload, expression);
    }
  }

  /**
   * Close the top overlay (dialog/drawer), optionally emitting a named result event as it closes.
   */
  record CloseOverlay(String event, String when) implements Step {
    public CloseOverlay() {
      this(null, null);
    }

    public CloseOverlay(String event) {
      this(event, null);
    }

    @Override
    public UICommand toCommand() {
      return event == null ? UICommand.closeModal() : UICommand.closeModal(event);
    }

    @Override
    public CloseOverlay when(String expression) {
      return new CloseOverlay(event, expression);
    }
  }

  /**
   * Run an action by id (the "call the server" verb, or another declared flow). With {@code
   * onSuccess} or {@code onError} the flow waits for it: on success it goes on with {@code
   * onSuccess} and then the steps after this one; on failure it runs {@code onError} and stops. A
   * cancelled action (a confirmation or a step-up the user cancelled, a page left while waiting)
   * runs neither, and nothing after it.
   */
  record RunAction(String actionId, List<Step> onSuccess, List<Step> onError, String when)
      implements Step {
    public RunAction {
      onSuccess = onSuccess == null ? null : List.copyOf(onSuccess);
      onError = onError == null ? null : List.copyOf(onError);
    }

    public RunAction(String actionId) {
      this(actionId, null, null, null);
    }

    @Override
    public UICommand toCommand() {
      return UICommand.runAction(actionId);
    }

    @Override
    public RunAction when(String expression) {
      return new RunAction(actionId, onSuccess, onError, expression);
    }

    /** This step, going on with {@code steps} once its action succeeded. */
    public RunAction withOnSuccess(Step... steps) {
      return new RunAction(actionId, List.of(steps), onError, when);
    }

    /** This step, running {@code steps} if its action failed. */
    public RunAction withOnError(Step... steps) {
      return new RunAction(actionId, onSuccess, List.of(steps), when);
    }

    @Override
    public boolean waits() {
      return onSuccess != null || onError != null || Step.super.waits();
    }
  }

  /** Mark the current view clean (e.g. after a save) — suppresses the unsaved-changes guard. */
  record MarkClean(String when) implements Step {
    public MarkClean() {
      this(null);
    }

    @Override
    public UICommand toCommand() {
      return UICommand.markAsClean();
    }

    @Override
    public MarkClean when(String expression) {
      return new MarkClean(expression);
    }
  }

  /** Mark the current view dirty — arms the unsaved-changes navigation guard. */
  record MarkDirty(String when) implements Step {
    public MarkDirty() {
      this(null);
    }

    @Override
    public UICommand toCommand() {
      return UICommand.markAsDirty();
    }

    @Override
    public MarkDirty when(String expression) {
      return new MarkDirty(expression);
    }
  }
}
