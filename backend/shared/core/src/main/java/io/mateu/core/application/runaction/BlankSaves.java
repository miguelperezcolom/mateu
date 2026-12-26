package io.mateu.core.application.runaction;

import io.mateu.core.application.security.MateuForbiddenException;
import io.mateu.core.domain.RequestOverride;
import io.mateu.core.domain.out.UiIncrementMapperProvider;
import io.mateu.core.infra.declarative.orchestrators.HostSaveIslands;
import io.mateu.core.infra.security.PageScope;
import io.mateu.uidl.UserFacingException;
import lombok.extern.slf4j.Slf4j;
import reactor.core.publisher.Flux;
import reactor.core.publisher.Mono;

/**
 * No save of a form one of whose parts the caller got without its load though they can edit some of
 * it: what they would save there is a blank nobody typed ({@link LoadLocks}). It is looked at on
 * the form that is saved ({@link SavedForm}) and on those of the islands posted with it, before any
 * of them is saved. Decided again now: who may edit what may have changed since the page was drawn.
 *
 * <p>A form that declares no such load is neither drawn nor refused ({@link DeclaredLoads}).
 */
@Slf4j
final class BlankSaves {

  static final String UNCHECKED =
      "This couldn't be saved: a part of the form couldn't be checked. Try again.";

  private BlankSaves() {}

  /** {@code instance}, unless {@code command} is such a save. */
  static Mono<Object> refused(
      Object instance, RunActionCommand command, UiIncrementMapperProvider mappers) {
    var actionId = command.actionId();
    var httpRequest = command.httpRequest();
    if (actionId == null
        || actionId.isBlank()
        || actionId.startsWith("__")
        || httpRequest == null) {
      return Mono.just(instance);
    }
    var form = SavedForm.of(instance, actionId, mappers, !LoadFallback.loadsLater(httpRequest));
    if (!LoadFallback.loadsLater(httpRequest)) {
      // it was never given the form: whatever it sends of it, nobody saw what was there
      return form == null
          ? Mono.just(instance)
          : LoadFallback.whyNot(form, command)
              .flatMap(why -> Mono.<Object>error(new UserFacingException(why)))
              .defaultIfEmpty(instance);
    }
    var own = form == null ? Mono.<String>empty() : whyNot(form, command);
    var islands =
        Flux.fromIterable(HostSaveIslands.postedWith(instance, httpRequest))
            .filter(island -> !dropped(island, instance.getClass(), httpRequest))
            .concatMap(
                island ->
                    whyNot(
                        new SavedForm(
                            island.type(),
                            apart -> DrawnLoads.page(island.edited().get(), apart, mappers),
                            true),
                        of(island, command)))
            .next()
            // posted with something else than a save: nothing of them is stored
            .filterWhen(
                why ->
                    form != null && form.saves()
                        ? Mono.just(true)
                        : isSave(instance, apart(command), mappers).onErrorReturn(true));
    return own.switchIfEmpty(islands)
        .flatMap(why -> Mono.<Object>error(new UserFacingException(why)))
        .defaultIfEmpty(instance);
  }

  private static Mono<Boolean> isSave(
      Object instance, RunActionCommand apart, UiIncrementMapperProvider mappers) {
    return Mono.defer(() -> DrawnLoads.page(instance, apart, mappers))
        .map(drawn -> LoadLocks.isSave(drawn, apart.actionId(), apart.httpRequest()));
  }

  /** Why {@code form} is not saved; empty when it is. */
  private static Mono<String> whyNot(SavedForm form, RunActionCommand command) {
    var declared = DeclaredLoads.of(form.type(), command.httpRequest());
    if (declared == DeclaredLoads.NO
        || (form.type() != Object.class && !LoadLocks.mayMix(form.type(), command.httpRequest()))) {
      return Mono.empty();
    }
    var apart = apart(command);
    return Mono.defer(() -> form.drawn().apply(apart))
        .filter(
            drawn ->
                form.saves() || LoadLocks.isSave(drawn, command.actionId(), apart.httpRequest()))
        .mapNotNull(drawn -> LoadLocks.leftBlank(drawn, apart.httpRequest()))
        .map(
            part ->
                part
                    + " isn't available to you, so this can't be saved. Cancel to leave without"
                    + " saving.")
        .onErrorResume(error -> unchecked(error, form, declared, command));
  }

  static Mono<String> unchecked(
      Throwable error, SavedForm form, DeclaredLoads declared, RunActionCommand command) {
    var forbidden = MateuForbiddenException.find(error);
    if (forbidden != null) {
      return Mono.error(forbidden);
    }
    if (error instanceof UserFacingException said
        && (declared == DeclaredLoads.YES || PageScope.RELOAD.equals(said.getMessage()))) {
      return Mono.error(said);
    }
    if (declared == DeclaredLoads.YES) {
      log.error(
          "The form {} of {} could not be drawn to check its parts: not saved",
          form.type().getName(),
          command.route(),
          error);
      return Mono.just(UNCHECKED);
    }
    log.warn(
        "The form {} of {} could not be drawn to check whether its parts loaded: saved without"
            + " checking",
        form.type().getName(),
        command.route(),
        error);
    return Mono.empty();
  }

  /**
   * Whether the request's values for {@code island} are dropped, so that it says nothing: a level
   * the caller may not change. An orchestrator is always looked at: what it edits is a form of its
   * own.
   */
  static boolean dropped(
      HostSaveIslands.Posted island,
      Class<?> host,
      io.mateu.uidl.interfaces.HttpRequest httpRequest) {
    return island.level() && LoadLocks.lockedByRole(host, island.key(), httpRequest);
  }

  /** {@code command} on a request of its own: what drawing leaves in it, the action never sees. */
  static RunActionCommand apart(RunActionCommand command) {
    return with(command, RequestOverride.apart(command.httpRequest()), command.serverSideType());
  }

  static RunActionCommand of(HostSaveIslands.Posted island, RunActionCommand host) {
    return with(host, island.request(), island.type().getName());
  }

  private static RunActionCommand with(
      RunActionCommand command, io.mateu.uidl.interfaces.HttpRequest request, String type) {
    return new RunActionCommand(
        command.baseUrl(),
        command.uiId(),
        command.route(),
        command.consumedRoute(),
        command.actionId(),
        request.runActionRq() == null
            ? command.componentState()
            : request.runActionRq().componentState(),
        command.appState(),
        command.initiatorComponentId(),
        request,
        type,
        command.serverSideComponentRoute());
  }
}
