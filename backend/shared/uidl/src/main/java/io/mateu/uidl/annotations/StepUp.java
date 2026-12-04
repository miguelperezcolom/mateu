package io.mateu.uidl.annotations;

import java.lang.annotation.Documented;
import java.lang.annotation.ElementType;
import java.lang.annotation.Retention;
import java.lang.annotation.RetentionPolicy;
import java.lang.annotation.Target;

/**
 * The action asks the user to confirm who they are right before it runs (step-up authentication):
 * re-entering a one-time code, a password… through a {@link io.mateu.uidl.security.StepUpProvider}.
 *
 * <p>The server refuses to run the action until the request carries a PROOF it issued itself:
 * short-lived, single-use and bound to the caller, the view, the action and the request's payload
 * (its component state and parameters). Without one it answers a {@code StepUpRequired} command
 * with a signed challenge; the renderer asks the user, sends the answer to the reserved action
 * {@code _step-up-verify}, and repeats the original request with the proof in the {@code
 * X-Mateu-Step-Up} header. The client never decides anything: a renderer that cannot ask shows the
 * refusal message and the action does not run.
 *
 * <p>On a method: that action. On a class (a crud, an editable view): the actions named in {@link
 * #actions()} — the crud's {@code save}, {@code create}, {@code delete}, {@code update-row}…
 *
 * <p>Composable (a semantic annotation may carry it).
 */
@Experimental("Step-up authentication (3.0)")
@Retention(RetentionPolicy.RUNTIME)
@Target({ElementType.METHOD, ElementType.TYPE, ElementType.ANNOTATION_TYPE})
@Documented
public @interface StepUp {

  /**
   * How long the proof stays valid after the user confirmed, as an ISO-8601 duration ({@code PT5M}
   * = five minutes, the default). The proof is single-use anyway; this bounds the time between the
   * confirmation and the action reaching the server.
   */
  String maxAge() default "PT5M";

  /**
   * The provider's {@link io.mateu.uidl.security.StepUpProvider#method() method} ({@code totp},
   * {@code password}…). Blank: the app's only provider (or the first registered).
   */
  String method() default "";

  /**
   * On a class: the action ids that need it. Ignored on a method. A class-level {@code @StepUp}
   * naming no action protects nothing.
   */
  String[] actions() default {};
}
