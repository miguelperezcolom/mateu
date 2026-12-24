package io.mateu.core.application.runaction;

import io.mateu.core.domain.out.UiIncrementMapperProvider;
import io.mateu.core.infra.declarative.orchestrators.HostSaveIslands;
import io.mateu.uidl.UserFacingException;
import reactor.core.publisher.Flux;
import reactor.core.publisher.Mono;

/**
 * No save of a page one of whose parts the caller got without its load though they can edit some of
 * it: what they would save there is a blank nobody typed ({@link LoadLocks}). The same for the
 * islands posted with it, looked at before any of them is saved. Decided again now: who may edit
 * what may have changed since the page was drawn.
 */
final class BlankSaves {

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
    var own =
        LoadLocks.mayMix(instance.getClass(), httpRequest)
            ? leftBlank(instance, command, mappers)
            : Mono.<String>empty();
    var islands =
        Flux.fromIterable(HostSaveIslands.postedWith(instance, httpRequest))
            // one the caller may not change says nothing: the request's values for it are dropped
            .filter(
                island ->
                    !LoadLocks.lockedByRole(instance.getClass(), island.key(), httpRequest)
                        && (island.type() == Object.class
                            || LoadLocks.mayMix(island.type(), island.request())))
            .concatMap(island -> leftBlank(island.edited().get(), of(island, command), mappers));
    return own.switchIfEmpty(islands.next())
        .filterWhen(
            part ->
                DrawnLoads.page(instance, command, mappers)
                    .map(drawn -> LoadLocks.isSave(drawn, actionId)))
        .flatMap(
            part ->
                Mono.<Object>error(
                    new UserFacingException(
                        part
                            + " isn't available to you, so this can't be saved. Cancel to leave"
                            + " without saving.")))
        .defaultIfEmpty(instance);
  }

  private static Mono<String> leftBlank(
      Object view, RunActionCommand command, UiIncrementMapperProvider mappers) {
    return DrawnLoads.page(view, command, mappers)
        .mapNotNull(drawn -> LoadLocks.leftBlank(drawn, command.httpRequest()));
  }

  private static RunActionCommand of(HostSaveIslands.Posted island, RunActionCommand host) {
    return new RunActionCommand(
        host.baseUrl(),
        host.uiId(),
        host.route(),
        host.consumedRoute(),
        "",
        island.request().runActionRq().componentState(),
        host.appState(),
        host.initiatorComponentId(),
        island.request(),
        island.type().getName(),
        null);
  }
}
