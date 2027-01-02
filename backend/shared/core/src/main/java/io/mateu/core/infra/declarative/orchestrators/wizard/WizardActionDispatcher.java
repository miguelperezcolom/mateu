package io.mateu.core.infra.declarative.orchestrators.wizard;

import static io.mateu.core.infra.reflection.read.AllFieldsProvider.getAllFields;
import static io.mateu.core.infra.reflection.read.AllMethodsProvider.getAllMethods;
import static io.mateu.core.infra.reflection.read.HolderFieldChecker.isNonDataHolder;
import static io.mateu.core.infra.reflection.read.ValueProvider.getValue;
import static io.mateu.core.infra.reflection.write.ValueWriter.setValue;

import io.mateu.core.domain.ActionEnablement;
import io.mateu.core.domain.FieldAccess;
import io.mateu.core.domain.act.FluentHandlerButtons;
import io.mateu.core.infra.reflection.MetaAnnotations;
import io.mateu.uidl.annotations.WizardCompletionAction;
import io.mateu.uidl.data.Button;
import io.mateu.uidl.data.Message;
import io.mateu.uidl.data.NotificationVariant;
import io.mateu.uidl.interfaces.Draftable;
import io.mateu.uidl.interfaces.HttpRequest;
import java.lang.reflect.InvocationTargetException;
import java.lang.reflect.Modifier;
import java.util.ArrayList;
import java.util.Collection;
import java.util.concurrent.atomic.AtomicBoolean;
import org.reactivestreams.Publisher;
import reactor.core.publisher.Flux;

final class WizardActionDispatcher {

  static Object dispatch(String actionId, Wizard wizard, HttpRequest httpRequest) {
    try {
      return dispatchInner(actionId, wizard, httpRequest);
    } catch (InvocationTargetException e) {
      // the @WizardCompletionAction method (user code) threw — surface its REAL cause, not the
      // reflective wrapper / the NoClassDefFoundError: lombok/Lombok that @SneakyThrows produced.
      var cause = e.getCause() != null ? e.getCause() : e;
      if (cause instanceof RuntimeException re) {
        throw re;
      }
      if (cause instanceof Error err) {
        throw err;
      }
      throw new RuntimeException(cause);
    } catch (Exception e) {
      throw e instanceof RuntimeException re ? re : new RuntimeException(e);
    }
  }

  private static Object dispatchInner(String actionId, Wizard wizard, HttpRequest httpRequest)
      throws Exception {
    if (actionId.startsWith("search-")) {
      return WizardLookupHandler.handleSearch(actionId, wizard, httpRequest);
    }
    if ("next".equals(actionId)) {
      var stepField = wizard.currentStepField();
      setValue(
          stepField,
          wizard,
          io.mateu.core.infra.reflection.ReflectionInstanceFactory.part(
              stepField, wizard, httpRequest));
      // A step is left only with its required fields filled in: the browser checks them first
      // (the action is validationRequired), and the server checks them again.
      var missing = requiredMissing(wizard, httpRequest);
      if (missing != null) {
        return missing;
      }
      // Branching: move to the next applicable non-result step (skipped steps don't apply given
      // the answers so far). The result step is only reached through the completion action.
      var next = wizard.nextApplicable(wizard.position);
      if (next >= 0) {
        var veto =
            wizard.beforeStepNavigate(
                wizard.stepName(wizard.position), wizard.stepName(next), httpRequest);
        if (veto != null) {
          return veto;
        }
        wizard.position = next;
      }
    }
    if ("skip".equals(actionId)) {
      // the user leaves this step for later: keep what was typed, require nothing
      hydrateCurrentStep(wizard, httpRequest);
      if (!wizard.stepSkippable(wizard.stepName(wizard.position))
          || !wizard.display().skip().enabled()) {
        return wizard;
      }
      var next = wizard.nextApplicable(wizard.position);
      if (next >= 0) {
        var veto =
            wizard.beforeStepNavigate(
                wizard.stepName(wizard.position), wizard.stepName(next), httpRequest);
        if (veto != null) {
          return veto;
        }
        wizard.position = next;
      }
      return wizard;
    }
    if ("saveDraft".equals(actionId) || "saveAndClose".equals(actionId)) {
      if (!(wizard instanceof Draftable draftable)) {
        return wizard;
      }
      var toggle =
          "saveDraft".equals(actionId)
              ? wizard.display().saveDraft()
              : wizard.display().saveAndClose();
      if (!toggle.enabled()) {
        return wizard;
      }
      // a draft may be incomplete: hydrate, never validate
      hydrateCurrentStep(wizard, httpRequest);
      var saved = draftable.saveDraft(httpRequest);
      if ("saveDraft".equals(actionId)) {
        return saved != null
            ? saved
            : Message.success(Wizard.translate("Draft saved", httpRequest));
      }
      return closingAnswer(
          saved instanceof Message message
              ? message
              : Message.success(Wizard.translate("Draft saved", httpRequest)),
          draftable.closeDraft(httpRequest));
    }
    if ("back".equals(actionId)) {
      var previous = wizard.previousApplicable(wizard.position);
      if (previous != wizard.position) {
        hydrateCurrentStep(wizard, httpRequest);
        var veto =
            wizard.beforeStepNavigate(
                wizard.stepName(wizard.position), wizard.stepName(previous), httpRequest);
        if (veto != null) {
          return veto;
        }
      }
      wizard.position = previous;
    }
    if ("goToStep".equals(actionId)) {
      // Clicking the drawer step pager jumps to an already-visited step (its field name arrives as
      // `_stepId`). Persist the current step first, then jump — only BACKWARD (target before the
      // current position), so we never skip the validation of the steps in between.
      var stepField = wizard.currentStepField();
      setValue(
          stepField,
          wizard,
          io.mateu.core.infra.reflection.ReflectionInstanceFactory.part(
              stepField, wizard, httpRequest));
      var params = httpRequest.runActionRq().parameters();
      var stepId = params != null ? params.get("_stepId") : null;
      if (stepId != null) {
        var fields = WizardStepInspector.getStepFields(wizard);
        for (int i = 0; i < fields.size() && i < wizard.position; i++) {
          if (fields.get(i).getName().equals(stepId.toString())) {
            var veto =
                wizard.beforeStepNavigate(
                    wizard.stepName(wizard.position), fields.get(i).getName(), httpRequest);
            if (veto != null) {
              return veto;
            }
            wizard.position = i;
            break;
          }
        }
      }
    }
    if (!"".equals(actionId)) {
      var found =
          getAllMethods(wizard.getClass()).stream()
              .filter(method -> MetaAnnotations.isPresent(method, WizardCompletionAction.class))
              .filter(method -> actionId.equals(method.getName()))
              .findFirst();
      if (found.isPresent()) {
        // (the only step of a wizard is no result: nothing was done before it)
        if (wizard.numberOfSteps() > 1 && wizard.position == wizard.numberOfSteps() - 1) {
          return wizard; // completed already: its result, never the work again
        }
        var stepField = wizard.currentStepField();
        setValue(
            stepField,
            wizard,
            io.mateu.core.infra.reflection.ReflectionInstanceFactory.part(
                stepField, wizard, httpRequest));
        var missing = requiredMissing(wizard, httpRequest);
        if (missing != null) {
          return missing;
        }
        var veto =
            wizard.beforeStepNavigate(
                wizard.stepName(wizard.position),
                wizard.stepName(wizard.numberOfSteps() - 1),
                httpRequest);
        if (veto != null) {
          return veto;
        }
        var method = found.get();
        io.mateu.core.application.security.ActionMethods.checkAccess(
            method, wizard.getClass(), httpRequest);
        if (!Modifier.isPublic(method.getModifiers())) {
          method.setAccessible(true);
        }
        var result = method.invoke(wizard);
        if (result instanceof Publisher<?> stream) {
          // A streamed completion (a LongTask's progress) is not the answer, it is the way to it:
          // once the stream is over the wizard lands on its result step, as with a null return.
          // Deferred so the result step reflects whatever the work set while it ran. A stream that
          // reports an error stays on the step, as a returned Message.error does.
          var failed = new AtomicBoolean();
          return Flux.concat(
              Flux.from(stream)
                  .doOnNext(
                      item -> {
                        if (item instanceof Message message
                            && message.variant() == NotificationVariant.error) {
                          failed.set(true);
                        }
                      }),
              Flux.defer(
                  () -> {
                    if (failed.get()) {
                      return Flux.empty();
                    }
                    wizard.position = wizard.numberOfSteps() - 1;
                    return Flux.just(wizard);
                  }));
        }
        // A completion that answers with a success / info Message ("Registration complete!") has
        // COMPLETED: the wizard lands on its result step AND shows the message. It used to return
        // the message alone, so the toast appeared over the last step still open for editing — the
        // user could not tell the work was done and could submit it again (UX review W-V-WIZARD).
        // An error Message keeps the user on the step to fix it.
        if (result instanceof Message message && message.variant() != NotificationVariant.error) {
          wizard.position = wizard.numberOfSteps() - 1;
          return java.util.List.of(message, wizard);
        }
        if (result instanceof Collection<?> many && isCompleted(many, wizard)) {
          // the same, said with more than one thing (two messages, a message and a command)
          wizard.position = wizard.numberOfSteps() - 1;
          var answers = new ArrayList<Object>(many);
          answers.remove(wizard);
          answers.add(wizard);
          return answers;
        }
        if (result != null && result != wizard) {
          return result;
        }
        wizard.position = wizard.numberOfSteps() - 1;
      } else {
        var button = stepButton(wizard, actionId, httpRequest);
        if (button != null) {
          return runStepButton(button, actionId, wizard, httpRequest);
        }
        var toolbarMethod = stepToolbarMethod(wizard, actionId);
        if (toolbarMethod != null) {
          return runStepToolbar(toolbarMethod, wizard, httpRequest);
        }
        var own = ownMethod(wizard, actionId, httpRequest);
        if (own != null) {
          hydrateCurrentStep(wizard, httpRequest);
          return runOn(own, wizard, wizard, httpRequest);
        }
      }
    }
    return wizard;
  }

  /**
   * Whether what the completion answered says that it is done: a message that is no error, or the
   * wizard itself, with nothing else to look at first (a dialog, a page, an error).
   */
  private static boolean isCompleted(Collection<?> answers, Wizard wizard) {
    var done = false;
    for (var answer : answers) {
      if (answer == wizard
          || (answer instanceof Message message
              && message.variant() != NotificationVariant.error)) {
        done = true;
      } else if (!(answer instanceof io.mateu.uidl.data.UICommand
          || answer instanceof java.net.URI
          || answer instanceof java.net.URL)) {
        return false;
      }
    }
    return done;
  }

  /** The ids the dispatcher answers itself: never taken for a step's toolbar method. */
  private static final java.util.Set<String> OWN_ACTIONS =
      java.util.Set.of("next", "back", "skip", "goToStep", "saveDraft", "saveAndClose");

  /**
   * The {@code @Toolbar} method called {@code actionId} of the step on screen — the button {@link
   * WizardButtonBuilder} draws for it — or null.
   */
  static java.lang.reflect.Method stepToolbarMethod(Wizard wizard, String actionId) {
    if (actionId == null || OWN_ACTIONS.contains(actionId) || wizard.position < 0) {
      return null;
    }
    return getAllMethods(wizard.currentStepField().getType()).stream()
        .filter(
            method -> MetaAnnotations.isPresent(method, io.mateu.uidl.annotations.Toolbar.class))
        .filter(method -> actionId.equals(method.getName()))
        .findFirst()
        .orElse(null);
  }

  /**
   * The wizard's own method called {@code actionId} — a {@code @Toolbar} or {@code @Button} drawn
   * in the page's bars, or one a trigger, a shortcut or a banner of the class names — or null.
   */
  private static java.lang.reflect.Method ownMethod(
      Wizard wizard, String actionId, HttpRequest httpRequest) {
    if (OWN_ACTIONS.contains(actionId)) {
      return null;
    }
    return getAllMethods(wizard.getClass()).stream()
        .filter(method -> actionId.equals(method.getName()))
        .filter(
            method ->
                io.mateu.core.application.security.ActionMethods.isInvocable(
                    method, wizard, httpRequest))
        .findFirst()
        .orElse(null);
  }

  /** The {@code Button} field of the step on screen that dispatches {@code actionId}, or null. */
  private static Button stepButton(Wizard wizard, String actionId, HttpRequest httpRequest) {
    if (OWN_ACTIONS.contains(actionId) || wizard.position < 0) {
      return null;
    }
    var step = wizard.getStep();
    if (step instanceof Class<?>) {
      return null;
    }
    return getAllFields(step.getClass()).stream()
        .filter(field -> Button.class.isAssignableFrom(field.getType()))
        .filter(field -> FieldAccess.isShown(step, field, httpRequest))
        .map(field -> (Button) getValue(field, step))
        .filter(
            button -> button != null && actionId.equals(FluentHandlerButtons.actionIdOf(button)))
        .findFirst()
        .orElse(null);
  }

  /**
   * A fluent button among the step's fields: its own handler, or the step method its action id
   * names, run on the step as the user left it.
   */
  private static Object runStepButton(
      Button button, String actionId, Wizard wizard, HttpRequest httpRequest) throws Exception {
    hydrateCurrentStep(wizard, httpRequest);
    if (FluentHandlerButtons.hasHandler(button)) {
      ownItsHandlers(wizard);
    }
    var hydrated = stepButton(wizard, actionId, httpRequest);
    if (hydrated != null && FluentHandlerButtons.hasHandler(hydrated)) {
      ActionEnablement.check(hydrated.enabledWhen(), hydrated.disabledReason(), httpRequest);
      io.mateu.core.application.security.ActionMethods.aboutToRun(httpRequest);
      if (hydrated.runnable() != null) {
        hydrated.runnable().run();
      }
      return answerOverStep(
          hydrated.callable() != null ? hydrated.callable().call() : null, wizard);
    }
    var method =
        getAllMethods(wizard.currentStepField().getType()).stream()
            .filter(m -> actionId.equals(m.getName()))
            .findFirst()
            .orElse(null);
    return method != null ? runStepToolbar(method, wizard, httpRequest) : wizard;
  }

  /**
   * A handler written where the field is declared belongs to the instance it was made in, and the
   * step was rebuilt from the state into another one: what the step holds is carried to an instance
   * whose handlers are its own.
   */
  private static void ownItsHandlers(Wizard wizard) throws Exception {
    var step = wizard.getStep();
    var constructor = step.getClass().getDeclaredConstructor();
    constructor.setAccessible(true);
    var own = constructor.newInstance();
    for (var field : getAllFields(step.getClass())) {
      if (Modifier.isStatic(field.getModifiers())
          || Modifier.isFinal(field.getModifiers())
          || isNonDataHolder(field)
          || Button.class.isAssignableFrom(field.getType())) {
        continue;
      }
      field.setAccessible(true);
      field.set(own, field.get(step));
    }
    setValue(wizard.currentStepField(), wizard, own);
  }

  private static Object answerOverStep(Object result, Wizard wizard) {
    if (result == null) {
      return wizard;
    }
    if (result instanceof Message message) {
      return java.util.List.of(message, wizard);
    }
    return result;
  }

  /**
   * Runs a step's toolbar method on the step as the user left it (hydrated, not validated: a helper
   * button such as "Suggest" or "Check" works on a half-filled step) and shows the wizard again on
   * the same step, with whatever the method changed. A message it answers shows over it; any other
   * answer (a navigation, an overlay…) is the answer.
   */
  private static Object runStepToolbar(
      java.lang.reflect.Method method, Wizard wizard, HttpRequest httpRequest) throws Exception {
    hydrateCurrentStep(wizard, httpRequest);
    return runOn(method, wizard.getStep(), wizard, httpRequest);
  }

  /** Runs {@code method} of the step, or of the wizard, and shows the step again. */
  private static Object runOn(
      java.lang.reflect.Method method, Object step, Wizard wizard, HttpRequest httpRequest)
      throws Exception {
    if (!io.mateu.core.application.security.ActionMethods.isInvocable(method, step, httpRequest)) {
      throw io.mateu.core.application.security.ActionMethods.notAnAction(
          step.getClass(), method.getName());
    }
    // last: checkAccess also claims the request's Idempotency-Key, which must follow every check
    io.mateu.core.application.security.ActionMethods.checkAccess(
        method, step.getClass(), httpRequest);
    method.setAccessible(true);
    var rq = httpRequest.runActionRq();
    var command =
        new io.mateu.core.application.runaction.RunActionCommand(
            "base_url",
            "uiId",
            rq.route(),
            rq.consumedRoute(),
            rq.actionId(),
            rq.componentState(),
            rq.appState(),
            rq.initiatorComponentId(),
            httpRequest,
            rq.serverSideType(),
            rq.serverSideComponentRoute());
    var result =
        io.mateu.core.infra.reflection.write.RunMethodActionRunner.invoke(method, step, command);
    return answerOverStep(result, wizard);
  }

  /** Rebuilds the current step from the request's state (no validation). */
  private static void hydrateCurrentStep(Wizard wizard, HttpRequest httpRequest) throws Exception {
    var stepField = wizard.currentStepField();
    setValue(
        stepField,
        wizard,
        io.mateu.core.infra.reflection.ReflectionInstanceFactory.part(
            stepField, wizard, httpRequest));
  }

  /**
   * An error naming the current step's required fields that are empty, or null when there are none.
   * The step must already be hydrated from the request's state.
   */
  static Message requiredMissing(Wizard wizard, HttpRequest httpRequest) {
    var missing = WizardStepValidator.missingRequired(wizard.getStep(), httpRequest);
    if (missing.isEmpty()) {
      return null;
    }
    return Message.error(
        Wizard.translate("Fill in the required fields", httpRequest)
            + ": "
            + String.join(", ", missing));
  }

  private WizardActionDispatcher() {}

  /**
   * The answer of "Save and close": the page is marked clean, then {@code close} (what {@link
   * Draftable#closeDraft} returned) decides the rest. Only a route ({@code URI} / {@code String})
   * navigates; null lands on {@code "/"}; a {@code Message} is shown INSTEAD of the default toast
   * and the default landing applies; a {@code UICommand} or anything else (a fragment, a component,
   * a list of them) is applied as such — it is never turned into a URL.
   */
  static Object closingAnswer(Message defaultToast, Object close) {
    var answer = new java.util.ArrayList<Object>();
    answer.add(close instanceof Message message ? message : defaultToast);
    answer.add(io.mateu.uidl.data.UICommand.markAsClean());
    if (close == null || close instanceof Message) {
      answer.add(io.mateu.uidl.data.UICommand.navigateTo("/"));
    } else if (close instanceof java.net.URI || close instanceof CharSequence) {
      answer.add(io.mateu.uidl.data.UICommand.navigateTo(close.toString()));
    } else if (close instanceof java.util.Collection<?> items) {
      answer.addAll(items);
    } else {
      answer.add(close);
    }
    return answer;
  }
}
