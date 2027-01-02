package io.mateu.core.application.runaction;

import io.mateu.core.application.contract.ModelViewContractExtractor;
import io.mateu.core.domain.ComponentState;
import io.mateu.core.domain.act.ActionRunnerProvider;
import io.mateu.core.domain.out.UiIncrementMapperProvider;
import io.mateu.core.infra.StructureHashPostProcessor;
import io.mateu.dtos.ModelViewContractDto;
import io.mateu.dtos.ServerSideComponentDto;
import io.mateu.dtos.UIIncrementDto;
import io.mateu.uidl.data.Text;
import io.mateu.uidl.interfaces.HttpRequest;
import io.mateu.uidl.interfaces.ReactiveRouteHandler;
import io.mateu.uidl.interfaces.RouteHandler;
import jakarta.inject.Inject;
import jakarta.inject.Named;
import jakarta.inject.Singleton;
import java.util.List;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import reactor.core.publisher.Flux;
import reactor.core.publisher.Mono;

@Slf4j
@Named
@Singleton
@RequiredArgsConstructor(onConstructor_ = @Inject)
public class RunActionUseCase {

  private final ActionRunnerProvider actionRunnerProvider;
  private final UiIncrementMapperProvider uiIncrementMapperProvider;
  private final ActionInstanceCreator actionInstanceCreator;
  private final YamlUidlLoader yamlUidlLoader;
  private final RestSourceRegistry restSourceRegistry;
  private final io.mateu.core.application.security.WireTypePolicy wireTypePolicy;
  private final io.mateu.core.application.authoring.UidlValidationService uidlValidationService;

  /** Looked up once, not injected: the constructor is the adapters' and the tests' contract. */
  private volatile CrudSubRouteNavigation crudSubRouteNavigation;

  private CrudSubRouteNavigation crudSubRouteNavigation() {
    var known = crudSubRouteNavigation;
    if (known == null) {
      try {
        known = io.mateu.uidl.di.MateuBeanProvider.getBean(CrudSubRouteNavigation.class);
      } catch (RuntimeException noProvider) {
        known = null;
      }
      crudSubRouteNavigation = known;
    }
    return known;
  }

  // ── Public static helpers: delegates, the implementation is domain-side ──────────────────
  // io.mateu.core.domain.ComponentState holds them; wrap / getState are deprecated in its favour.

  public static void setResolvedRoute(HttpRequest httpRequest, String route) {
    ComponentState.setResolvedRoute(httpRequest, route);
  }

  public static void setResolvedRoute(HttpRequest httpRequest, String route, boolean force) {
    ComponentState.setResolvedRoute(httpRequest, route, force);
  }

  public static void setResolvedPath(HttpRequest httpRequest, String path) {
    ComponentState.setResolvedPath(httpRequest, path);
  }

  /**
   * A LOAD of the mount root ({@code route ""}) that names no type and has consumed nothing ({@code
   * consumedRoute ""}) is what a micro frontend embedding a whole app at its root sends: the same
   * place as the top-level page load, which spells it {@code _empty}. Read as such — it answered
   * "Page not found". No shell asks for its content that way (an app's home is its first menu leaf,
   * or {@code _no_home_route}), so nothing that works today changes.
   */
  static RunActionCommand asMountRootLoad(RunActionCommand command) {
    var route = command.route() == null ? null : command.route().replaceAll("^/+|/+$", "");
    var blank = (java.util.function.Predicate<String>) s -> s == null || s.isEmpty();
    if (route != null
        && route.isEmpty()
        && "".equals(command.consumedRoute())
        && blank.test(command.actionId())
        && blank.test(command.serverSideType())) {
      return command.withConsumedRoute("_empty");
    }
    return command;
  }

  // ── Main entry point ──────────────────────────────────────────────────────

  public Flux<UIIncrementDto> handle(RunActionCommand received) {
    var incoming = addressed(received);
    // one span + metrics per request (OpenTelemetry, when the app has it) and the audit listeners
    return io.mateu.core.infra.observability.Observability.observe(
        incoming.route(),
        incoming.actionId(),
        incoming.serverSideType(),
        incoming.httpRequest(),
        () -> handleRequest(incoming));
  }

  /** The request with its addresses in their final form, for everything that reads them. */
  private static RunActionCommand addressed(RunActionCommand command) {
    var httpRequest = command.httpRequest();
    var rq = httpRequest == null ? null : httpRequest.runActionRq();
    if (rq != null) {
      var addressed =
          io.mateu.core.domain.RequestOverride.withAddresses(rq, RunActionUseCase::finalAddress);
      if (!addressed.equals(rq)) {
        httpRequest = io.mateu.core.domain.RequestOverride.withRunActionRq(httpRequest, addressed);
      }
    }
    return command
        .withRoute(finalAddress(command.route()))
        .withConsumedRoute(finalAddress(command.consumedRoute()))
        .withServerSideComponentRoute(finalAddress(command.serverSideComponentRoute()))
        .withHttpRequest(httpRequest);
  }

  /**
   * An address in its final form, as everything that reads it takes it: what comes after {@code ?}
   * is not touched, and no two slashes go together before it.
   */
  public static String finalAddress(String address) {
    if (address == null) {
      return null;
    }
    var query = address.indexOf('?');
    var end = query < 0 ? address.length() : query;
    return address.substring(0, end).replaceAll("/{2,}", "/") + address.substring(end);
  }

  private Flux<UIIncrementDto> handleRequest(RunActionCommand incoming) {
    log.debug("run action {}", incoming.actionId());
    final RunActionCommand guarded;
    // The client names the server-side type it is talking to; only types the application exposes
    // may be resolved (C1). Refused here, before anything loads, instantiates or asks the
    // container for the class — every path below (contract, preview, rest proxy, actions) and
    // every entry point (the generated controllers, /mateu/mcp) goes through this method.
    try {
      wireTypePolicy.check(incoming.serverSideType(), incoming.route(), incoming.httpRequest());
      // the YAML access keys: a refused route / declared action answers 403, and fields locked
      // for the caller lose their client-sent values (the data twin of @EyesOnly & co.)
      // a route that repeats the mount it was sent to (/e2-demo/page to /e2-demo) is the same
      // place as the relative one (/page): read it as such, or the app answers for its own content
      // and the shell reloads forever (see MountPrefixedRoutes)
      var relative = asMountRootLoad(MountPrefixedRoutes.relativize(incoming));
      guarded = yamlUidlLoader != null ? yamlUidlLoader.guard(relative) : relative;
    } catch (io.mateu.core.application.security.MateuForbiddenException e) {
      return RESTFETCH_ACTION.equals(incoming.actionId()) && LoadCalls.isLoad(incoming)
          ? Flux.just(LoadCalls.refused()) // one answer, whatever closed it
          : Flux.error(e);
    }
    if (LoadFallback.isAnActionLoad(guarded)) {
      return guarded(
          guarded, () -> Flux.error(new io.mateu.uidl.UserFacingException(LoadFallback.NOTICE)));
    }
    return LoadFallback.postsIslands(guarded)
        ? guarded(
            guarded,
            () ->
                LoadFallback.withoutReplacedIslands(guarded, uiIncrementMapperProvider)
                    .flatMapMany(this::handleGuarded))
        : handleGuarded(guarded);
  }

  private Flux<UIIncrementDto> handleGuarded(RunActionCommand guarded) {
    final RunActionCommand command;
    try {
      // the islands that take part in the host's save (design A2/A5): a lazy level's state joins
      // the host's under its path before the host is built
      command =
          YamlUidlLoader.withoutKept(
              io.mateu.core.infra.declarative.orchestrators.HostSaveIslands.mergeLevels(guarded));
    } catch (io.mateu.core.application.security.MateuForbiddenException e) {
      return Flux.error(e);
    }
    // a request carrying an Idempotency-Key (the mobile app's offline send queue) runs once per
    // caller, action and key: a repeat gets the first answer back (IdempotencyKeys). The key stays
    // PENDING while the request is handled and is claimed at IdempotencyKeys.checkpoint — where
    // the action is about to run, after every check it is subject to — so a request refused by any
    // rule is never answered from memory; the caller's complete identity is part of the key, so
    // changed grants never replay. Its own refusal (too many keyed runs in flight) answers through
    // the error boundary.
    return guarded(
        command,
        () ->
            io.mateu.core.infra.idempotency.IdempotencyKeys.guarded(
                command.httpRequest(), command.actionId(), () -> dispatch(command)));
  }

  private Flux<UIIncrementDto> dispatch(RunActionCommand command) {
    // The reserved actions answer through the same error boundary as every other action: an
    // exception in one of them is the generic message + reference, never a raw 500 (NM2).
    if (CONTRACT_ACTION.equals(command.actionId())) {
      return guarded(command, () -> handleContract(command));
    }
    if (PREVIEW_ACTION.equals(command.actionId())) {
      return guarded(command, () -> handlePreview(command));
    }
    if (VALIDATE_ACTION.equals(command.actionId())) {
      if (!validationServed(command.httpRequest())) {
        return Flux.error(
            new io.mateu.core.application.security.MateuForbiddenException(
                VALIDATE_ACTION
                    + " is served only to MCP callers, or with "
                    + io.mateu.core.application.mcp.McpEndpoint.ENABLED_PROPERTY
                    + "=true or "
                    + io.mateu.core.infra.dev.DevMode.PROPERTY
                    + "=true"));
      }
      return guarded(command, () -> handleValidate(command));
    }
    if (RESTFETCH_ACTION.equals(command.actionId())) {
      return guarded(command, () -> handleRestFetch(command));
    }
    if (CONTENT_SLOTS_ACTION.equals(command.actionId())) {
      if (!io.mateu.core.infra.MateuSettings.isTrue(CONTENT_SLOTS_ENABLED)) {
        return Flux.error(
            new io.mateu.core.application.security.MateuForbiddenException(
                CONTENT_SLOTS_ACTION + " is served only with " + CONTENT_SLOTS_ENABLED + "=true"));
      }
      return guarded(
          command,
          () ->
              Flux.just(
                  UIIncrementDto.builder()
                      .appData(
                          java.util.Map.of(
                              CONTENT_SLOTS_KEY,
                              io.mateu.core.application.microfrontends.ContentSlotDescriptors.load(
                                  Thread.currentThread().getContextClassLoader() != null
                                      ? Thread.currentThread().getContextClassLoader()
                                      : RunActionUseCase.class.getClassLoader(),
                                  io.mateu.core.infra.WireMapper.shared())))
                      .build()));
    }
    if (APP_SOURCE_ACTION.equals(command.actionId())) {
      return guarded(command, () -> handleAppSource(command));
    }
    if (io.mateu.core.application.progress.ProgressTasks.CANCEL_ACTION.equals(command.actionId())) {
      // the user cancels a running task (the renderer's Cancel): no instance to resolve, and only
      // the caller's own task can be stopped
      var parameters =
          command.httpRequest() != null && command.httpRequest().runActionRq() != null
              ? command.httpRequest().runActionRq().parameters()
              : null;
      var taskId = parameters != null ? parameters.get("taskId") : null;
      return guarded(
          command,
          () ->
              io.mateu.core.application.progress.ProgressTasks.cancel(
                  taskId != null ? String.valueOf(taskId) : null, command.httpRequest()));
    }
    if (io.mateu.core.application.progress.ProgressTasks.TASKS_ACTION.equals(command.actionId())) {
      // a reloaded page asks which of the tasks it remembers are still there: only the caller's
      var parameters =
          command.httpRequest() != null && command.httpRequest().runActionRq() != null
              ? command.httpRequest().runActionRq().parameters()
              : null;
      var ids = parameters != null ? parameters.get("taskIds") : null;
      var taskIds =
          ids instanceof java.util.Collection<?> list
              ? list.stream().filter(java.util.Objects::nonNull).map(String::valueOf).toList()
              : ids != null ? List.of(String.valueOf(ids)) : List.<String>of();
      return guarded(
          command,
          () ->
              io.mateu.core.application.progress.ProgressTasks.tasks(
                  taskIds, command.httpRequest()));
    }
    if (io.mateu.core.application.progress.ProgressTasks.RESUME_ACTION.equals(command.actionId())) {
      // …and follows each one again (over the SSE endpoint); not tracked again: a resume stream
      // ending is not its task ending
      var parameters =
          command.httpRequest() != null && command.httpRequest().runActionRq() != null
              ? command.httpRequest().runActionRq().parameters()
              : null;
      var taskId = parameters != null ? parameters.get("taskId") : null;
      return guarded(
          command,
          () ->
              io.mateu.core.application.progress.ProgressTasks.resume(
                  taskId != null ? String.valueOf(taskId) : null, command.httpRequest()));
    }
    return (resolveInstance(command)
            .flatMap(instance -> BlankSaves.refused(instance, command, uiIncrementMapperProvider))
            .flatMapMany(
                instance ->
                    actionRunnerProvider
                        .get(
                            instance,
                            command.actionId(),
                            command.consumedRoute(),
                            command.route(),
                            command.httpRequest())
                        .run(instance, command)
                        .doOnNext(
                            result -> {
                              // what the application's own code answered, from its page; the page
                              // itself is not vouched for by being answered
                              if (result != instance) {
                                io.mateu.core.domain.out.componentmapper.ScopeSeals.answered(
                                    result, command.httpRequest());
                              }
                            })
                        .map(result -> CrudForms.onItsPage(instance, result, command))
                        .flatMap(
                            result ->
                                mapToUiIncrement(result, command)
                                    // a view other hosts embed says whether they may cache it
                                    .map(
                                        increment ->
                                            io.mateu.core.application.microfrontends
                                                .FragmentCachePolicies.stamp(
                                                increment,
                                                command.actionId(),
                                                command.httpRequest(),
                                                result,
                                                instance))
                                    // the action ids this response hands out for the view (a
                                    // dialog's confirm, an undo): strict mode accepts them back
                                    .doOnNext(
                                        increment ->
                                            io.mateu.core.domain.out.fragmentmapper.mappers
                                                .IssuedActions.record(
                                                instance, increment, command.httpRequest())))))
        // the micro frontends this server resolves (resolve = SERVER, content slots), in order:
        // a stream's increments must not overtake each other while one waits for its remotes
        .concatMap(increment -> resolveMicroFrontends(increment, command))
        .doOnError(
            e -> {
              var notFound = missingOnLoad(e, command);
              if (notFound != null) {
                // not an application error: the route names something that is not there
                // one INFO line, like an access log 404: no state, no stack trace
                log.info("Not found: route {} — {}", command.route(), notFound.getMessage());
              }
              // anything else is logged by the ErrorBoundary, once, with its reference id
            })
        .onErrorResume(
            error -> {
              var replay = io.mateu.core.infra.idempotency.IdempotencyKeys.Replay.find(error);
              if (replay != null) {
                // a known Idempotency-Key stopped the run at its checkpoint: IdempotencyKeys
                // answers with the remembered run — never an error message of its own
                return Mono.error(replay);
              }
              var forbidden =
                  io.mateu.core.application.security.MateuForbiddenException.find(error);
              if (forbidden != null) {
                // a refused request is not an application error to show: it answers 403
                return Mono.error(forbidden);
              }
              var stepUp = io.mateu.core.infra.security.stepup.StepUpRequiredException.find(error);
              if (stepUp != null) {
                // a @StepUp action without its proof: it did not run, the renderer asks the user
                return Mono.just(
                    io.mateu.core.infra.security.stepup.StepUpGate.answer(
                        stepUp, command.httpRequest()));
              }
              var noParent = io.mateu.core.domain.out.componentmapper.ScopeSeals.NoParent.in(error);
              if (noParent != null) {
                return Mono.just(noParent(noParent, command));
              }
              var notFound = missingOnLoad(error, command);
              if (notFound != null) {
                // the page that was asked for does not exist: a not-found page in its place
                io.mateu.core.infra.observability.RequestObservation.outcome(
                    command.httpRequest(),
                    io.mateu.uidl.audit.ActionOutcome.NOT_FOUND,
                    notFound,
                    null);
                return mapToUiIncrement(NotFoundPage.forMissing(notFound, command), command);
              }
              // the user sees a UserFacingException's / validation message, or a generic one with
              // a reference id the full error is logged under (never a raw exception message)
              return mapToUiIncrement(
                  ErrorBoundary.toMessage(error, command.actionId(), command.httpRequest()),
                  command);
            })
        .switchIfEmpty(
            Mono.defer(
                () -> {
                  io.mateu.core.infra.observability.RequestObservation.outcome(
                      command.httpRequest(),
                      io.mateu.uidl.audit.ActionOutcome.NOT_FOUND,
                      null,
                      null);
                  return NotFoundPage.isLoad(command.actionId())
                      // a route that resolves to nothing: the same not-found page
                      ? mapToUiIncrement(
                          NotFoundPage.forUnknownRoute(
                              command,
                              yamlUidlLoader != null ? yamlUidlLoader.specProblems() : null),
                          command)
                      : mapToUiIncrement(
                          Text.builder().text("Not found.").style("color: red;").build(), command);
                }))
        // an embedded micro frontend (MicroFrontend.chrome) is a block of another page: whatever
        // produced them, the window's commands (title, history, favicon) are not its to send
        .map(increment -> EmbeddedWindowCommands.strip(increment, command.httpRequest()))
        // an inbox message to a signed-in caller is kept (InboxStore) and pushed to their other
        // sessions: it is still in the bell after a reload
        .map(
            increment ->
                io.mateu.core.application.notifications.Inbox.storeMessages(
                    increment, command.httpRequest()))
        // a task (LongTask) the stream reports is registered while it runs, so its user can cancel
        // it, and always ends with a terminal Progress (failed / cancelled when it did not finish)
        .transform(
            stream ->
                io.mateu.core.application.progress.ProgressTasks.track(
                    stream, command.httpRequest()));
  }

  /**
   * A reserved action's answer, run through the error boundary: a refusal stays a 403, anything
   * else that fails — even synchronously, while building the answer — is the generic message with a
   * reference id (logged once, at ERROR, under it).
   */
  private Flux<UIIncrementDto> guarded(
      RunActionCommand command, java.util.function.Supplier<Flux<UIIncrementDto>> branch) {
    return Flux.defer(branch)
        .onErrorResume(
            error -> {
              var replay = io.mateu.core.infra.idempotency.IdempotencyKeys.Replay.find(error);
              if (replay != null) {
                return Flux.error(replay);
              }
              var forbidden =
                  io.mateu.core.application.security.MateuForbiddenException.find(error);
              if (forbidden != null) {
                return Flux.error(forbidden);
              }
              var stepUp = io.mateu.core.infra.security.stepup.StepUpRequiredException.find(error);
              if (stepUp != null) {
                return Flux.just(
                    io.mateu.core.infra.security.stepup.StepUpGate.answer(
                        stepUp, command.httpRequest()));
              }
              var noParent = io.mateu.core.domain.out.componentmapper.ScopeSeals.NoParent.in(error);
              if (noParent != null) {
                return Flux.just(noParent(noParent, command));
              }
              return mapToUiIncrement(
                      ErrorBoundary.toMessage(error, command.actionId(), command.httpRequest()),
                      command)
                  .flux();
            });
  }

  private static UIIncrementDto noParent(
      io.mateu.core.domain.out.componentmapper.ScopeSeals.NoParent list, RunActionCommand command) {
    return NoParentAnswer.to(
        command,
        io.mateu.core.infra.declarative.BuiltInTexts.translate(list.said(), command.httpRequest()));
  }

  /**
   * Whether {@value #VALIDATE_ACTION} is served for this request: to an MCP tool call (the native
   * endpoint marks its requests), or when the app chose to expose its authoring plane — {@code
   * mateu.mcp.enabled=true} (the sidecar's authoring tools call it over the sync endpoint) or dev
   * mode. Otherwise it would hand any anonymous caller of a production app a validator over the
   * app's own catalogues (sources, partials, actions, routes).
   */
  static boolean validationServed(HttpRequest httpRequest) {
    if (httpRequest != null
        && Boolean.TRUE.equals(
            httpRequest.getAttribute(io.mateu.core.application.mcp.McpService.MCP_REQUEST))) {
      return true;
    }
    return io.mateu.core.infra.MateuSettings.isTrue(
            io.mateu.core.application.mcp.McpEndpoint.ENABLED_PROPERTY)
        || io.mateu.core.infra.dev.DevMode.enabled();
  }

  /**
   * The instance the request is addressed to, as every path sees it: created for the route, checked
   * against its class-level {@code @EyesOnly}, bridged into the CRUD engine when it is a plain
   * routed Listing declaring interaction capabilities (BEFORE routing/dispatch, so it gets the
   * mediator with only its declared routes), routed when it handles routes itself, and checked
   * again on what a route handler handed over.
   */
  private Mono<?> resolveInstance(RunActionCommand command) {
    return Mono.just(command)
        .doOnNext(this::guardScope)
        .doOnNext(io.mateu.core.infra.security.StoredForm::judgeNamed)
        .flatMap(ignored -> actionInstanceCreator.createInstance(command))
        .map(instance -> enforceClassLevelAccess(instance, command))
        .map(instance -> enforceSealedScope(instance, command))
        .map(
            instance ->
                io.mateu.core.infra.declarative.orchestrators.crud.CapabilityCrud.bridgeIfNeeded(
                    instance, command.componentState()))
        .map(
            instance -> {
              // named before routing: a route handler (a crud's record page) hands over the wire
              // answer, which is not a view model and keeps this name
              io.mateu.core.infra.observability.RequestObservation.view(
                  command.httpRequest(), instance);
              return instance;
            })
        .flatMap(instance -> routeIfNeeded(command, instance))
        .map(instance -> enforceClassLevelAccess(instance, command))
        .map(
            instance -> {
              io.mateu.core.domain.RoutedView.set(instance, command.httpRequest());
              io.mateu.core.infra.observability.RequestObservation.view(
                  command.httpRequest(), instance);
              // a page overriding a crud's sub-screen gets the crud's navigation
              var navigation = crudSubRouteNavigation();
              if (navigation != null) {
                navigation.mark(instance, command);
              }
              return instance;
            })
        .flatMap(
            instance -> {
              // access is judged on the view that finally opened, whatever the request said
              var again =
                  yamlUidlLoader == null ? null : yamlUidlLoader.guardOpened(command, instance);
              if (again != null) {
                return resolveInstance(again);
              }
              if (command.actionId() != null && !command.actionId().isBlank()) {
                io.mateu.core.infra.security.StoredForm.judgeOpened(instance, command);
              }
              return Mono.just(instance);
            });
  }

  /**
   * The {@link java.util.NoSuchElementException} behind a failed LOAD of a route — the record or
   * screen the route names does not exist — or null when the failure is anything else, or happened
   * running an action on a screen that does exist.
   */
  private static java.util.NoSuchElementException missingOnLoad(
      Throwable error, RunActionCommand command) {
    return NotFoundPage.isLoad(command.actionId()) ? NotFoundPage.find(error) : null;
  }

  // ── Bindable contract ─────────────────────────────────────────────────────
  // A reserved "action" that returns the ModelView's bindable contract (its fields + actions)
  // instead of running anything: the visual-builder tooling POSTs a normal sync request with the
  // ModelView as serverSideType and this actionId, and reads the contract off the response's
  // appData. Reuses the real mapping (so the contract can't drift) and rides the existing
  // transport,
  // so it needs no new endpoint on any adapter. The contract itself is computed by
  // ModelViewContractExtractor over the mapped component. Key in appData:
  public static final String CONTRACT_ACTION = "__contract__";

  /**
   * Reserved action answering the application's content slot descriptor (every module's {@code
   * META-INF/mateu/content-slots.json}, merged) in {@code appData._contentSlots} — for the content
   * service to register the slots. Off unless {@value #CONTENT_SLOTS_ENABLED}{@code =true}: it
   * describes the application's screens.
   */
  public static final String CONTENT_SLOTS_ACTION = "__content_slots__";

  public static final String CONTENT_SLOTS_KEY = "_contentSlots";
  public static final String CONTENT_SLOTS_ENABLED = "mateu.content-slots.descriptor.enabled";
  public static final String CONTRACT_KEY = "_contract";

  private Flux<UIIncrementDto> handleContract(RunActionCommand command) {
    return resolveInstance(command)
        // Map the instance as a plain load (no action is run) so we get its component, then reduce
        // the response to just the extracted contract.
        .flatMap(instance -> mapToUiIncrement(instance, command))
        .map(RunActionUseCase::toContractResponse)
        .flux();
  }

  private static UIIncrementDto toContractResponse(UIIncrementDto increment) {
    return UIIncrementDto.builder()
        .appData(java.util.Map.of(CONTRACT_KEY, extractContract(increment)))
        .build();
  }

  private static ModelViewContractDto extractContract(UIIncrementDto increment) {
    if (increment.fragments() == null) {
      return new ModelViewContractDto(null, List.of(), List.of());
    }
    return increment.fragments().stream()
        .map(fragment -> fragment.component())
        .filter(component -> component instanceof ServerSideComponentDto)
        .map(component -> ModelViewContractExtractor.extract((ServerSideComponentDto) component))
        .findFirst()
        .orElse(new ModelViewContractDto(null, List.of(), List.of()));
  }

  // ── Live preview ──────────────────────────────────────────────────────────
  // Renders arbitrary YAML page TEXT (the visual builder sends the editor's current, unsaved
  // content in parameters._yaml) into the same wire increment a real route would produce, so the
  // plugin's preview is faithful (real mapper) and updates as you type. The layout only — no
  // ModelView instance/data is bound (a layout preview).
  public static final String PREVIEW_ACTION = "__preview__";
  public static final String PREVIEW_YAML_KEY = "_yaml";

  private Flux<UIIncrementDto> handlePreview(RunActionCommand command) {
    var rq = command.httpRequest() != null ? command.httpRequest().runActionRq() : null;
    var parameters = rq != null ? rq.parameters() : null;
    var yaml =
        parameters != null ? String.valueOf(parameters.getOrDefault(PREVIEW_YAML_KEY, "")) : "";
    if (yaml.getBytes(java.nio.charset.StandardCharsets.UTF_8).length
        > io.mateu.core.application.authoring.UidlValidator.MAX_YAML_BYTES) {
      return mapToUiIncrement(
              Text.builder().text("The YAML is too large to preview").style("color: red;").build(),
              command)
          .flux();
    }
    var parsed = yamlUidlLoader.parseTextReporting(yaml);
    var component = parsed.component();
    if (component == null) {
      // Say WHY: "invalid" alone sent the author hunting through the whole file.
      var text =
          parsed.problem() != null ? "Invalid YAML — " + parsed.problem() : "Invalid or empty YAML";
      return mapToUiIncrement(Text.builder().text(text).style("color: red;").build(), command)
          .flux();
    }
    var increment = mapToUiIncrement(component, command);
    // an agent's definition (render-screen, a live push): nothing in it may run script in the tab
    return (UntrustedDefinition.requested(parameters)
            ? increment.map(
                dto -> UntrustedDefinition.neutralize(dto, io.mateu.core.infra.WireMapper.shared()))
            : increment)
        .flux();
  }

  // Validates arbitrary YAML definition TEXT (parameters._yaml) against the generated schema and
  // this app's catalogues, answering the report on appData._validation — what the MCP authoring
  // tool mateu_validate_uidl (native endpoint and sidecar alike) is built on. Like __preview__ it
  // renders nothing and changes nothing; it runs through the same request path, so the caller's
  // identity and the route's access rules apply to it as to any other action.
  public static final String VALIDATE_ACTION = "__validate__";
  public static final String VALIDATION_KEY = "_validation";

  private Flux<UIIncrementDto> handleValidate(RunActionCommand command) {
    var rq = command.httpRequest() != null ? command.httpRequest().runActionRq() : null;
    var parameters = rq != null ? rq.parameters() : null;
    var raw = parameters != null ? parameters.get(PREVIEW_YAML_KEY) : null;
    var report = uidlValidationService.validate(raw == null ? "" : String.valueOf(raw));
    var appData = new java.util.LinkedHashMap<String, Object>();
    appData.put(
        VALIDATION_KEY,
        io.mateu.core.infra.WireMapper.shared().convertValue(report, java.util.Map.class));
    return Flux.just(UIIncrementDto.builder().appData(appData).build());
  }

  // ── Server-side proxy fetch ────────────────────────────────────────────────
  // PROXY mode of the external-REST features (@RestOptions/@RestListing/@RestAction/@RestData): the
  // browser posts this reserved action with the source's id/kind instead of fetching the endpoint
  // itself, and the SERVER does the fetch — resolving CORS (browser↔Mateu is same-origin) and
  // injecting ${secret.X} auth server-side (never on the client). The declared RestDataSource is
  // resolved from the annotation (RestSourceResolver), never from a client-supplied url. The raw
  // JSON body rides back on appData._restfetch; the renderer maps it exactly as in direct mode.
  public static final String RESTFETCH_ACTION = "__restfetch__";
  public static final String RESTFETCH_KEY = "_restfetch";
  // A proxied call that failed rides back here instead of on _restfetch, so the renderer shows the
  // error rather than treating an empty body as success. {status, message} — status 0 = transport.
  public static final String RESTFETCH_ERROR_KEY = "_restfetchError";

  private Flux<UIIncrementDto> handleRestFetch(RunActionCommand command) {
    if (LoadCalls.isLoad(command) && !LoadFallback.loadsLater(command.httpRequest())) {
      return Flux.just(LoadCalls.refused());
    }
    return resolveInstance(command)
        // The upstream call is a BLOCKING java.net.http send (once per selected row on the bulk
        // path): it must not run on the reactive event-loop thread that serves every other request,
        // so the whole fetch moves to the bounded elastic pool, made for exactly this.
        .flatMap(
            instance ->
                Mono.fromCallable(
                        () ->
                            LoadCalls.isLoad(command)
                                ? new LoadCalls(restProxy(), uiIncrementMapperProvider)
                                    .fetch(instance, command)
                                : restProxy().fetch(instance, command))
                    .subscribeOn(reactor.core.scheduler.Schedulers.boundedElastic()))
        // a part of a page that is not the caller's is refused like one that is not in it
        .onErrorResume(
            io.mateu.core.application.security.MateuForbiddenException.class,
            e ->
                LoadCalls.isLoad(command)
                    ? Mono.just(LoadCalls.refused())
                    : Mono.<UIIncrementDto>error(e))
        .onErrorResume(
            io.mateu.uidl.UserFacingException.class,
            e ->
                LoadCalls.isLoad(command)
                        && io.mateu.core.infra.security.PageScope.RELOAD.equals(e.getMessage())
                    ? Mono.just(LoadCalls.stale())
                    : Mono.<UIIncrementDto>error(e))
        .flux();
  }

  // ── App-shell sources through the server ───────────────────────────────────
  // A data-authored shell (type: AppShell) feeds its context pickers, notification inbox and
  // palette search from REST sources. A DIRECT source is fetched by the browser (served and static
  // alike); a PROXIED one comes here: the browser names the ROLE (and the picker's field), never a
  // url — the source is the one the SHELL declares, resolved against the catalogue the server
  // holds, so this can no more be turned into an open relay than __restfetch__ can.
  public static final String APP_SOURCE_ACTION = "_appsource";

  private Flux<UIIncrementDto> handleAppSource(RunActionCommand command) {
    // The shell and its source are resolved HERE, on the request's thread (its class loader is the
    // one the specs are read with); only the blocking upstream call moves to the elastic pool.
    java.util.concurrent.Callable<UIIncrementDto> call;
    try {
      call = restProxy().appSourceCall(command);
    } catch (RuntimeException e) {
      return Flux.error(e);
    }
    return Mono.fromCallable(call)
        .subscribeOn(reactor.core.scheduler.Schedulers.boundedElastic())
        .flux();
  }

  private volatile RestProxyCalls restProxy;

  /** The proxied REST calls, sharing this use case's catalogue, shell resolution and secrets. */
  private RestProxyCalls restProxy() {
    var proxy = restProxy;
    if (proxy == null) {
      proxy = new RestProxyCalls(restSourceRegistry, actionInstanceCreator, this::resolveSecret);
      restProxy = proxy;
    }
    return proxy;
  }

  /** What a proxied response's body becomes (see {@link RestProxyCalls#parseBody}). */
  static Object parseBody(String body) throws java.io.IOException {
    return RestProxyCalls.parseBody(body);
  }

  /** Built the first time a response carries a micro frontend to resolve. */
  private volatile io.mateu.core.application.microfrontends.MicroFrontendServerResolver
      microFrontendResolver;

  private Mono<UIIncrementDto> resolveMicroFrontends(
      UIIncrementDto increment, RunActionCommand command) {
    if (!io.mateu.core.application.microfrontends.MicroFrontendServerResolver.pending(
        command.httpRequest())) {
      return Mono.just(increment);
    }
    var resolver = microFrontendResolver;
    if (resolver == null) {
      resolver = io.mateu.core.infra.remote.MicroFrontendResolution.fromContainer();
      microFrontendResolver = resolver;
    }
    return resolver.resolve(increment, command.httpRequest());
  }

  /** A {@code ${secret.X}} value (see {@link SecretResolver#resolve(String)}). */
  String resolveSecret(String key) {
    return SecretResolver.resolve(key);
  }

  private Mono<UIIncrementDto> mapToUiIncrement(Object result, RunActionCommand command) {
    return uiIncrementMapperProvider
        .get(result)
        .map(
            result,
            command.baseUrl(),
            command.route(),
            command.consumedRoute(),
            command.initiatorComponentId(),
            command.httpRequest())
        .map(
            increment ->
                io.mateu.core.domain.out.fragmentmapper.mappers.LastLook.at(
                    increment, command.httpRequest()))
        // Stamp each routed component with a structure hash (ETag) and, when the client echoed a
        // still-matching hash, omit the structure so only state/data travel (phase b of the client
        // structure cache). This is the single chokepoint every increment mapper flows through.
        // The catalogue entries the response names by ref, BEFORE the structure may be omitted: a
        // page with no app shell receives no AppDto, and so no catalogue, any other way.
        .map(io.mateu.core.domain.out.fragmentmapper.mappers.ReferencedRestSources::apply)
        // the `route` scope: every level's path parameters, in the data of each drawn view
        .map(increment -> RouteParamsData.apply(increment, command.route(), command.httpRequest()))
        // the rows of a listing with columns the server loads after them
        .flatMap(increment -> RowSeals.apply(increment, command, uiIncrementMapperProvider))
        // ...a renderer that does not load parts after the page gets none
        .map(increment -> LoadFallback.apply(increment, command))
        .map(increment -> SameRecord.apply(increment, command))
        // ...and no source that would fill what is locked for the caller
        .map(increment -> LoadLocks.apply(increment, command.httpRequest()))
        .map(
            increment ->
                io.mateu.core.domain.out.componentmapper.ScopeSeals.sealPage(
                    increment, command.httpRequest()))
        .map(
            increment ->
                io.mateu.core.domain.out.componentmapper.ScopeSeals.reseal(
                    increment, command.httpRequest()))
        .map(increment -> StructureHashPostProcessor.apply(increment, knownStructureHash(command)))
        .doOnNext(RunActionUseCase::recordEmittedTypes);
  }

  /**
   * Remembers the server-side types this response hands to the client, which will name them back on
   * its next request (see {@link io.mateu.core.application.security.WireTypePolicy}).
   */
  private static void recordEmittedTypes(UIIncrementDto increment) {
    if (increment == null || increment.fragments() == null) {
      return;
    }
    for (var fragment : increment.fragments()) {
      if (fragment != null) {
        recordEmittedTypes(fragment.component(), 0);
      }
    }
  }

  private static void recordEmittedTypes(io.mateu.dtos.ComponentDto component, int depth) {
    if (component == null || depth > 64) {
      return;
    }
    if (component instanceof ServerSideComponentDto serverSide) {
      io.mateu.core.application.security.WireTypes.emitted(serverSide.serverSideType());
    }
    if (component.children() != null) {
      for (var child : component.children()) {
        recordEmittedTypes(child, depth + 1);
      }
    }
  }

  private static String knownStructureHash(RunActionCommand command) {
    var rq = command.httpRequest() != null ? command.httpRequest().runActionRq() : null;
    return rq != null ? rq.knownStructureHash() : null;
  }

  // ── Routing ───────────────────────────────────────────────────────────────

  /**
   * A class-level {@code @EyesOnly} on the view the request resolved to must hold on EVERY request,
   * including the first load of a route — where the client names no {@code serverSideType} yet, so
   * {@link io.mateu.core.application.security.WireTypePolicy#check} has nothing to refuse. Without
   * this a restricted screen was only hidden from the menu: typing its URL rendered it. Checked on
   * the instance created for the route and again on what a {@code RouteHandler} hands over.
   */
  /**
   * What the page a list is embedded in fixes (its booking: whose rows it lists) comes from the
   * page's seal, never from the request: the instance's context fields, hydrated from the state,
   * take the sealed values, and a request the seal does not cover is refused before the instance is
   * built ({@link io.mateu.core.domain.out.componentmapper.ScopeSeals.Guard}).
   */
  private Object enforceSealedScope(Object instance, RunActionCommand command) {
    if (instance == null || instance instanceof Mono<?>) {
      return instance;
    }
    Class<?> type = instance.getClass();
    if (type.getName().contains("$$") && type.getSuperclass() != null) {
      type = type.getSuperclass();
    }
    io.mateu.core.domain.out.componentmapper.ScopeSeals.rememberRouted(type, command.httpRequest());
    var guard = io.mateu.core.domain.out.componentmapper.ScopeSeals.guardOf(command.httpRequest());
    return guard == null ? instance : guard.enforce(instance, type);
  }

  /** What every instance created for this request is checked against (its page's seal). */
  private void guardScope(RunActionCommand command) {
    io.mateu.core.infra.security.PageScope.begin(command.httpRequest());
    io.mateu.core.domain.out.componentmapper.ScopeSeals.guard(
        command.route(),
        command.serverSideComponentRoute(),
        command.componentState(),
        () ->
            wireTypePolicy == null
                ? java.util.List.<String>of()
                : wireTypePolicy.exposedTypeNames(),
        command.httpRequest());
  }

  static Object enforceClassLevelAccess(Object instance, RunActionCommand command) {
    if (instance == null || instance instanceof Mono<?>) {
      return instance;
    }
    Class<?> type = instance.getClass();
    if (type.getName().contains("$$") && type.getSuperclass() != null) {
      type = type.getSuperclass(); // a container proxy: the annotations live on the user class
    }
    if (!io.mateu.core.application.security.WireTypePolicy.classLevelAccessGranted(
        type, command.httpRequest())) {
      log.warn(
          "Refused request: route '{}' resolved to @EyesOnly type '{}' and the caller's token does"
              + " not satisfy it",
          command.route(),
          type.getName());
      throw new io.mateu.core.application.security.MateuForbiddenException(
          "route not allowed for caller: " + command.route());
    }
    return instance;
  }

  static Mono<?> routeIfNeeded(RunActionCommand command, Object instance) {
    if (instance instanceof Mono<?> mono) {
      // flatMap, not map: routeIfNeeded answers a Mono, and map would emit that Mono itself as the
      // "instance" — the action would then run against a MonoJust instead of the view model.
      return mono.flatMap(i -> routeIfNeeded(command, i));
    }
    if (instance instanceof RouteHandler handlesRoute) {
      io.mateu.core.application.microfrontends.FragmentCachePolicies.rememberRouteOwner(
          command.httpRequest(), instance);
      return Mono.just(handlesRoute.handleRoute(command.route(), command.httpRequest()));
    }
    if (instance instanceof ReactiveRouteHandler handlesRoute) {
      io.mateu.core.application.microfrontends.FragmentCachePolicies.rememberRouteOwner(
          command.httpRequest(), instance);
      return handlesRoute.handleRoute(command.route(), command.httpRequest());
    }
    return Mono.just(instance);
  }
}
