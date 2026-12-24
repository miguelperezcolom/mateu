package io.mateu.core.domain.out.componentmapper;

import io.mateu.core.infra.declarative.orchestrators.MultiView;
import io.mateu.core.infra.reflection.MetaAnnotations;
import io.mateu.uidl.annotations.Inline;
import io.mateu.uidl.annotations.UI;
import io.mateu.uidl.data.CustomField;
import io.mateu.uidl.data.ServerSideComponent;
import io.mateu.uidl.di.MateuBeanProvider;
import io.mateu.uidl.fluent.Action;
import io.mateu.uidl.fluent.ActionSupplier;
import io.mateu.uidl.fluent.AppShell;
import io.mateu.uidl.fluent.AppVariant;
import io.mateu.uidl.fluent.Component;
import io.mateu.uidl.interfaces.HttpRequest;
import java.lang.reflect.Field;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * Renders a form field whose type is a routed orchestrator (a {@link MultiView} subclass such as an
 * {@code EditableView} or {@code AutoCrud}) as an embedded mediator sub-app.
 *
 * <p>Instead of treating the orchestrator as a plain nested form, it emits an {@link AppShell} with
 * {@link AppVariant#MEDIATOR}. The frontend mounts an independent {@code <mateu-ux>} bound to the
 * orchestrator's own route and server-side type, so the embedded view loads, routes and toggles
 * (e.g. view ↔ edit) on its own without affecting the host page or sibling sections.
 */
public final class EmbeddedOrchestratorFieldBuilder {

  /**
   * Query-string marker appended to an embedded orchestrator's home route so the orchestrator can
   * tell it is running embedded (a mediator inside a host page) rather than as a top-level view.
   * Embedded orchestrators toggle their internal views in place instead of navigating the browser.
   */
  public static final String EMBEDDED_MARKER = "_embeddedMediator";

  /**
   * Additional marker (set when the host field carries {@link Inline}) that asks the embedded
   * orchestrator to render without the outer page chrome — no title/subtitle/kpis/badges in the
   * page header and no outlined Card wrapper around a single-section form. Used so the embedded
   * view blends into a host tab/section without duplicate framing.
   */
  static final String INLINE_MARKER = "_inline";

  /**
   * Marker on a {@code @Subresource} island: the listing does not draw its own title — the host
   * draws it (with the help line) above the island, or leaves it out when it only repeats the tab.
   */
  static final String HIDE_TITLE_MARKER = "_hideTitle";

  /** Marker carrying the names a {@code @Subresource}'s parent fixes (its scope). */
  static final String SCOPE_MARKER = "_scope";

  /**
   * Whether the request comes from an orchestrator embedded in a host page: a list in a tab. Its
   * load carries the marker in its route; its actions name the HOST's route, and carry the marker
   * in the state the load left in the browser.
   */
  public static boolean isEmbeddedRequest(HttpRequest httpRequest) {
    var rq = httpRequest == null ? null : httpRequest.runActionRq();
    if (rq == null) {
      return false;
    }
    if (rq.componentState() != null) {
      var marker = String.valueOf(rq.componentState().get(EMBEDDED_MARKER));
      if ("true".equals(marker) || "1".equals(marker)) {
        return true;
      }
    }
    return (rq.route() != null && rq.route().contains(EMBEDDED_MARKER))
        || (rq.serverSideComponentRoute() != null
            && rq.serverSideComponentRoute().contains(EMBEDDED_MARKER));
  }

  /** The scope names an island's route carries ({@code _scope=a,b}), or empty. */
  public static java.util.Set<String> scopeOf(HttpRequest httpRequest) {
    var rq = httpRequest == null ? null : httpRequest.runActionRq();
    var names = new java.util.LinkedHashSet<String>();
    if (rq == null) {
      return names;
    }
    for (var route : new String[] {rq.route(), rq.serverSideComponentRoute()}) {
      if (route == null || !route.contains(SCOPE_MARKER + "=")) {
        continue;
      }
      var value = route.substring(route.indexOf(SCOPE_MARKER + "=") + SCOPE_MARKER.length() + 1);
      value = value.split("[&?]")[0];
      for (var name : value.split(",")) {
        if (!name.isBlank()) {
          names.add(name.trim());
        }
      }
    }
    return names;
  }

  /** Marker on a lazy ({@code @Subresource(load = ON_OPEN)}) island: loaded when shown. */
  static final String LAZY_MARKER = "_lazy";

  /**
   * Marker of an island taking part in its host's save (design A2/A5): its value is the key the
   * client posts the island's state under ({@code componentState._islands.<key>}).
   */
  public static final String HOST_SAVE_MARKER =
      io.mateu.core.infra.declarative.orchestrators.HostSaveIslands.HOST_SAVE_MARKER;

  /** Marker of a lazy tab's level island: the level is drawn without a page header of its own. */
  static final String LEVEL_MARKER = "_level";

  /** Whether the current request is a lazy tab's level island (no page header of its own). */
  public static boolean isLevelRequest(HttpRequest httpRequest) {
    var rq = httpRequest == null ? null : httpRequest.runActionRq();
    if (rq == null) {
      return false;
    }
    if (rq.componentState() != null
        && "true".equals(String.valueOf(rq.componentState().get(LEVEL_MARKER)))) {
      return true;
    }
    return (rq.route() != null && rq.route().contains(LEVEL_MARKER + "=1"))
        || (rq.serverSideComponentRoute() != null
            && rq.serverSideComponentRoute().contains(LEVEL_MARKER + "=1"));
  }

  /** Whether the current request is an island taking part in its host's save. */
  public static boolean isHostSaveRequest(HttpRequest httpRequest) {
    var rq = httpRequest == null ? null : httpRequest.runActionRq();
    if (rq == null) {
      return false;
    }
    if (rq.componentState() != null && rq.componentState().get(HOST_SAVE_MARKER) != null) {
      return true;
    }
    return (rq.route() != null && rq.route().contains(HOST_SAVE_MARKER + "="))
        || (rq.serverSideComponentRoute() != null
            && rq.serverSideComponentRoute().contains(HOST_SAVE_MARKER + "="));
  }

  /**
   * A LAZY TAB's level (design A5): the nested form a field holds, sent as an island loaded the
   * first time it is shown instead of with the page. The island is addressed by the level's type
   * (its route is only a namespace), starts from the level's current values (the host's state under
   * the field's path) and takes part in the host's save: the client posts its state under that path
   * ({@code _islands.conditions-allotment}) and the server merges it into the host's before the
   * host is built ({@code HostSaveIslands.mergeLevels}).
   */
  static Component lazyLevel(
      String prefix,
      Field field,
      Object hostInstance,
      String initiatorComponentId,
      HttpRequest httpRequest,
      int maxColumns) {
    var value =
        hostInstance == null || hostInstance instanceof Class
            ? null
            : io.mateu.core.infra.reflection.read.ValueProvider.getValueOrNewInstance(
                field, hostInstance, httpRequest);
    var type = userClassOf(value != null ? value.getClass() : field.getType());
    var key = (prefix == null ? "" : prefix) + field.getName();
    var route = "/_level/" + field.getDeclaringClass().getSimpleName() + "/" + key;
    var markedRoute =
        route
            + "?"
            + EMBEDDED_MARKER
            + "=1&"
            + LAZY_MARKER
            + "=1&"
            + LEVEL_MARKER
            + "=1&"
            + HOST_SAVE_MARKER
            + "="
            + key;
    var componentId = (initiatorComponentId != null ? initiatorComponentId : "") + "_level_" + key;
    Map<String, Object> initialData = new LinkedHashMap<>();
    if (value != null) {
      // the level's current values: the island starts where the host is
      if (io.mateu.core.domain.ComponentState.getState(value, httpRequest)
          instanceof Map<?, ?> state) {
        state.forEach((k, v) -> initialData.put(String.valueOf(k), v));
      }
    }
    initialData.put(EMBEDDED_MARKER, true);
    initialData.put(LEVEL_MARKER, true);
    initialData.put(HOST_SAVE_MARKER, key);
    return mediator(type, route, markedRoute, componentId, initialData, httpRequest);
  }

  /** Whether the current request is an island whose listing must not draw its own title. */
  public static boolean isHideTitleRequest(HttpRequest httpRequest) {
    var rq = httpRequest == null ? null : httpRequest.runActionRq();
    if (rq == null) {
      return false;
    }
    if (rq.componentState() != null
        && "true".equals(String.valueOf(rq.componentState().get(HIDE_TITLE_MARKER)))) {
      return true;
    }
    return (rq.route() != null && rq.route().contains(HIDE_TITLE_MARKER))
        || (rq.serverSideComponentRoute() != null
            && rq.serverSideComponentRoute().contains(HIDE_TITLE_MARKER));
  }

  static boolean isOrchestrator(Class<?> type) {
    return MultiView.class.isAssignableFrom(type);
  }

  /**
   * Whether a field is drawn as an island of its own: an orchestrator, or a plain {@code Listing}
   * declared {@code @Subresource} — a record's read-only sub-list needs no crud. Any other
   * {@code @Subresource} type has nothing to load, and used to draw an empty box: it fails here,
   * naming the field.
   */
  static boolean isIsland(Field field, Class<?> type) {
    if (isOrchestrator(type)) {
      return true;
    }
    if (!Subresources.isSubresource(field)) {
      return false;
    }
    if (io.mateu.uidl.interfaces.Listing.class.isAssignableFrom(type)
        || io.mateu.uidl.interfaces.ReactiveListing.class.isAssignableFrom(type)) {
      return true;
    }
    throw new IllegalStateException(
        "@Subresource "
            + field.getDeclaringClass().getSimpleName()
            + "."
            + field.getName()
            + " is a "
            + type.getSimpleName()
            + ", which is neither a listing nor a crud, so there is nothing to embed. Declare a"
            + " type that implements Listing (or extends AutoCrud), or remove @Subresource.");
  }

  /**
   * Whether the current request targets an embedded orchestrator that was marked {@link Inline} on
   * the host field — so the inner view should drop its own page chrome and section card.
   */
  public static boolean isInlineRequest(HttpRequest httpRequest) {
    var rq = httpRequest.runActionRq();
    if (rq == null) {
      return false;
    }
    if (rq.componentState() != null
        && "true".equals(String.valueOf(rq.componentState().get(INLINE_MARKER)))) {
      return true;
    }
    return (rq.route() != null && rq.route().contains(INLINE_MARKER))
        || (rq.serverSideComponentRoute() != null
            && rq.serverSideComponentRoute().contains(INLINE_MARKER));
  }

  static Component build(
      String prefix,
      Field field,
      Object hostInstance,
      String initiatorComponentId,
      HttpRequest httpRequest,
      int maxColumns) {
    return build(
        prefix,
        field,
        field.getType(),
        null,
        hostInstance,
        initiatorComponentId,
        httpRequest,
        maxColumns);
  }

  /**
   * The island of an orchestrator a field holds — or PRODUCES: a {@code Callable}/{@code Supplier}
   * field ({@code () -> crud.withHotelId(id)}) is embedded as the orchestrator it returned, its
   * class ({@code produced.getClass()}, a container proxy unwrapped) deciding the route and its
   * state seeding the island. {@code produced} null = the field's own value.
   */
  static Component build(
      String prefix,
      Field field,
      Class<?> declaredType,
      Object produced,
      Object hostInstance,
      String initiatorComponentId,
      HttpRequest httpRequest,
      int maxColumns) {
    var type = userClassOf(produced != null ? produced.getClass() : declaredType);
    var subresource = Subresources.isSubresource(field) ? Subresources.of(field) : null;
    var route = routeOf(type);
    if (route.isEmpty()) {
      route = registryRouteOf(type);
    }
    if (route.isEmpty()) {
      if (subresource == null) {
        // The island would load route "" — the app's ROOT — and render the whole page inside
        // itself, which renders the island again: an endless reload with nothing on screen to say
        // why. Fail where the cause is.
        throw new IllegalStateException(
            field.getDeclaringClass().getSimpleName()
                + "."
                + field.getName()
                + " embeds "
                + type.getSimpleName()
                + ", an orchestrator with no route of its own, so its island would load the app's"
                + " root route and render the page inside itself forever. Give "
                + type.getSimpleName()
                + " a route (@UI(\"/…\") or a routes.yaml entry), or declare the field"
                + " @Subresource.");
      }
      // a sub-resource needs no route of its own: its island is addressed by its type, and the
      // route is only the namespace its internal views (list / record / new) live under
      route = "/_subresource/" + field.getDeclaringClass().getSimpleName() + "/" + field.getName();
    }
    var baseUrl = (String) httpRequest.getAttribute("baseUrl");
    if (baseUrl == null) {
      baseUrl = "";
    }
    var componentId =
        (initiatorComponentId != null ? initiatorComponentId : "")
            + "_"
            + (prefix == null ? "" : prefix)
            + field.getName();
    var inline = MetaAnnotations.isPresent(field, Inline.class);
    var markedRoute = route + (route.contains("?") ? "&" : "?") + EMBEDDED_MARKER + "=1";
    if (inline) {
      markedRoute += "&" + INLINE_MARKER + "=1";
    }
    // an island taking part in the host's save (design A2): its editor without Save / Cancel, its
    // state posted with the host's validated actions under this key
    var hostSaveKey =
        inline && MetaAnnotations.find(field, Inline.class).participatesInHostSave()
            ? (prefix == null ? "" : prefix) + field.getName()
            : null;
    if (hostSaveKey != null) {
      markedRoute += "&" + HOST_SAVE_MARKER + "=" + hostSaveKey;
    }
    var subresourceContext =
        subresource != null
            ? Subresources.context(field, hostInstance, httpRequest)
            : Map.<String, Object>of();
    if (subresource != null) {
      markedRoute += "&" + HIDE_TITLE_MARKER + "=1";
      if (!subresourceContext.isEmpty()) {
        // the names the parent fixes: the island's listing shows them as its scope, never as
        // filters the user can remove (or that leak into the page's query string)
        markedRoute += "&" + SCOPE_MARKER + "=" + String.join(",", subresourceContext.keySet());
      }
      if (subresource.load() == io.mateu.uidl.annotations.Subresource.Load.ON_OPEN) {
        markedRoute += "&" + LAZY_MARKER + "=1";
      }
    }
    Map<String, Object> initialData = new LinkedHashMap<>();
    initialData.put(EMBEDDED_MARKER, true);
    if (inline) {
      initialData.put(INLINE_MARKER, true);
    }
    if (hostSaveKey != null) {
      initialData.put(HOST_SAVE_MARKER, hostSaveKey);
    }
    if (subresource != null) {
      initialData.put(HIDE_TITLE_MARKER, true);
      // the parent, as context (route params, same-named host fields, explicit bindings)
      initialData.putAll(subresourceContext);
    }
    // Seed the host field VALUE's simple state into the island's initialData (which becomes its
    // componentState), so an orchestrator the host code configured (e.g. `documento.setStayId(id)`)
    // hydrates with that context on its very first render — without events or route params.
    if (produced != null) {
      seedValueState(produced, initialData);
    } else {
      seedInstanceState(field, hostInstance, initialData);
    }
    // what the page fixes (its context and the values it seeded), sealed: the island's requests
    // are checked against it (ScopeSeals)
    var seal =
        ScopeSeals.issue(
            type,
            ScopeSeals.originOf(field),
            subresource != null,
            initialData,
            subresource == null
                ? java.util.Set.of()
                : Subresources.unreadable(field, hostInstance, httpRequest),
            hostInstance,
            httpRequest);
    // what the caller may not read is in the seal, which only the server opens, not in the state
    initialData.keySet().removeAll(io.mateu.core.domain.FieldAccess.unreadable(type, httpRequest));
    if (subresource != null) {
      initialData.keySet().removeAll(Subresources.unreadable(field, hostInstance, httpRequest));
    }
    if (seal != null) {
      markedRoute += "&" + ScopeSeals.SEAL_MARKER + "=" + seal;
      initialData.put(ScopeSeals.SEAL_MARKER, seal);
    }
    var app =
        AppShell.builder()
            .clientSideComponentId(componentId + "_app")
            .serverSideType(type.getName())
            .homeServerSideType(type.getName())
            .homeRoute(markedRoute)
            .homeConsumedRoute(route)
            .homeBaseUrl(baseUrl)
            .route(route)
            .variant(AppVariant.MEDIATOR)
            .style("width: 100%;")
            .build();
    // Wrap the mediator app in a ServerSideComponent that carries the orchestrator's own actions
    // (edit/save/cancel…). Mirrors the standalone mediator: its component claims those actions, so
    // a
    // toolbar button click is dispatched to the orchestrator instead of bubbling out to the host.
    // The marker travels in serverSideComponentRoute so the orchestrator toggles in place.
    var wrapper =
        ServerSideComponent.builder()
            .id(componentId)
            .serverSideType(type.getName())
            .route(markedRoute)
            .initialData(initialData)
            .actions(orchestratorActions(type, httpRequest))
            .children(List.of(app))
            .style("width: 100%;")
            .build();
    return CustomField.builder()
        .label("")
        .content(
            subresource != null
                ? withHeader(field, subresource, hostInstance, wrapper, httpRequest)
                : wrapper)
        .colspan(maxColumns)
        .style("width: 100%;")
        .build();
  }

  /**
   * An orchestrator (a crud, an editable view…) handed to an {@code EmbeddedView}: the same
   * independent mediator island a form field of that type becomes, routed relative to ITSELF. It
   * used to map through the orchestrator's own {@code dto()}, which binds the mediator to the
   * request's route — the HOST page's — so the island's first load rendered the host inside itself,
   * which rendered the island again ("request loop detected" / "Not found").
   *
   * <p>The island's route is the orchestrator's own (its {@code @UI} or a routes.yaml entry); one
   * with none is addressed by its type, the route being only the namespace its internal views (list
   * / record / new) live under — like a {@code @Subresource}.
   */
  public static Component embedded(
      Object orchestrator, String initiatorComponentId, HttpRequest httpRequest) {
    var type = orchestrator.getClass();
    var route = routeOf(type);
    if (route.isEmpty()) {
      route = registryRouteOf(type);
    }
    if (route.isEmpty()) {
      route = "/_embedded/" + type.getSimpleName();
    }
    var componentId =
        (initiatorComponentId != null ? initiatorComponentId : "")
            + "_embedded_"
            + type.getSimpleName();
    var markedRoute = route + (route.contains("?") ? "&" : "?") + EMBEDDED_MARKER + "=1";
    Map<String, Object> initialData = new LinkedHashMap<>();
    initialData.put(EMBEDDED_MARKER, true);
    seedValueState(orchestrator, initialData);
    var seal =
        ScopeSeals.issue(
            type,
            "_embedded." + type.getSimpleName(),
            false,
            initialData,
            orchestrator,
            httpRequest);
    initialData.keySet().removeAll(io.mateu.core.domain.FieldAccess.unreadable(type, httpRequest));
    if (seal != null) {
      markedRoute += "&" + ScopeSeals.SEAL_MARKER + "=" + seal;
      initialData.put(ScopeSeals.SEAL_MARKER, seal);
    }
    return mediator(type, route, markedRoute, componentId, initialData, httpRequest);
  }

  /** The mediator app inside its server-side wrapper, which claims the orchestrator's actions. */
  private static ServerSideComponent mediator(
      Class<?> type,
      String route,
      String markedRoute,
      String componentId,
      Map<String, Object> initialData,
      HttpRequest httpRequest) {
    var baseUrl = (String) httpRequest.getAttribute("baseUrl");
    if (baseUrl == null) {
      baseUrl = "";
    }
    var app =
        AppShell.builder()
            .clientSideComponentId(componentId + "_app")
            .serverSideType(type.getName())
            .homeServerSideType(type.getName())
            .homeRoute(markedRoute)
            .homeConsumedRoute(route)
            .homeBaseUrl(baseUrl)
            .route(route)
            .variant(AppVariant.MEDIATOR)
            .style("width: 100%;")
            .build();
    return ServerSideComponent.builder()
        .id(componentId)
        .serverSideType(type.getName())
        .route(markedRoute)
        .initialData(initialData)
        .actions(orchestratorActions(type, httpRequest))
        .children(List.of(app))
        .style("width: 100%;")
        .build();
  }

  /**
   * A sub-resource's header — its title and help line — above its island. The title is left out
   * when it would only repeat what is already on screen: the tab's label, the page's title, or a
   * tab that holds this listing alone (the tab IS its label).
   */
  private static Component withHeader(
      Field field,
      io.mateu.uidl.annotations.Subresource subresource,
      Object hostInstance,
      Component island,
      HttpRequest httpRequest) {
    var title = Subresources.title(field);
    var current =
        httpRequest == null
            ? null
            : httpRequest.getAttribute(Subresources.CURRENT_TAB)
                    instanceof Subresources.CurrentTab t
                ? t
                : null;
    var showTitle =
        subresource.showTitle()
            && !(current != null
                && (title.equalsIgnoreCase(current.label())
                    || (current.subresources() == 1 && current.fields() == 1)))
            && !title.equalsIgnoreCase(pageTitleOf(hostInstance));
    var content = new java.util.ArrayList<Component>();
    if (showTitle) {
      content.add(
          io.mateu.uidl.data.Text.builder()
              .text(title)
              .container(io.mateu.uidl.data.TextContainer.h3)
              .variants(List.of())
              .noMargins(true)
              .style("")
              .cssClasses("mateu-subresource-title")
              .attributes(Map.of())
              .build());
    }
    if (!subresource.help().isBlank()) {
      content.add(
          io.mateu.uidl.data.Text.builder()
              .text(subresource.help())
              .container(io.mateu.uidl.data.TextContainer.p)
              .variants(List.of())
              .noMargins(true)
              .style("color: var(--lumo-secondary-text-color, #666); margin: 0 0 .5rem 0;")
              .cssClasses("mateu-subresource-help")
              .attributes(Map.of())
              .build());
    }
    if (content.isEmpty()) {
      return island;
    }
    content.add(island);
    return io.mateu.uidl.data.VerticalLayout.builder()
        .content(content)
        .style("width: 100%; gap: .25rem;")
        .cssClasses("mateu-subresource")
        .build();
  }

  private static String pageTitleOf(Object hostInstance) {
    if (hostInstance == null || hostInstance instanceof Class) {
      return "";
    }
    try {
      var title = ReflectionPageMapper.getTitle(hostInstance);
      return title == null ? "" : title;
    } catch (Throwable t) {
      return "";
    }
  }

  /** The route an authored routes.yaml entry gives the type (one with no path parameters). */
  private static String registryRouteOf(Class<?> type) {
    try {
      var registry =
          io.mateu.uidl.di.MateuBeanProvider.getBean(
              io.mateu.core.application.runaction.RouteRegistry.class);
      if (registry == null) {
        return "";
      }
      return registry.authored().routes().stream()
          .filter(entry -> type.getName().equals(entry.viewModel()))
          .filter(entry -> entry.pathParams().isEmpty())
          .map(entry -> "/" + entry.route().replaceAll("^/+", ""))
          .findFirst()
          .orElse("");
    } catch (Throwable t) {
      return "";
    }
  }

  /**
   * Copies the host field value's SIMPLE fields (String/Number/Boolean/enum, non-null) into the
   * island's initialData. Complex members (models, holders) stay behind — the orchestrator loads
   * them itself from the seeded context.
   */
  private static void seedInstanceState(
      Field field, Object hostInstance, Map<String, Object> initialData) {
    if (hostInstance == null || hostInstance instanceof Class) {
      return;
    }
    try {
      seedValueState(
          io.mateu.core.infra.reflection.read.ValueProvider.getValue(field, hostInstance),
          initialData);
    } catch (Exception ignored) {
      // best effort — an unseedable island still works, it just starts without host context
    }
  }

  /** {@link #seedInstanceState} for a value in hand (an EmbeddedView's orchestrator). */
  static void seedValueState(Object value, Map<String, Object> initialData) {
    if (value == null) {
      return;
    }
    try {
      // the class's own fields and its parents' (a scoped crud keeps its scope in a shared base
      // class), up to Mateu's own base classes, whose fields are the framework's, not context
      var members = new java.util.ArrayList<Field>();
      for (Class<?> c = value.getClass();
          c != null
              && c != Object.class
              && !c.getName().startsWith("io.mateu.core.infra.")
              && !c.getName().startsWith("io.mateu.uidl.");
          c = c.getSuperclass()) {
        members.addAll(List.of(c.getDeclaredFields()));
      }
      for (Field member : members) {
        if (java.lang.reflect.Modifier.isStatic(member.getModifiers())
            || initialData.containsKey(member.getName())) {
          continue;
        }
        var memberType = member.getType();
        var simple =
            String.class.equals(memberType)
                || Number.class.isAssignableFrom(memberType)
                || memberType.isPrimitive()
                || Boolean.class.equals(memberType)
                || memberType.isEnum();
        if (!simple) {
          continue;
        }
        member.setAccessible(true);
        var memberValue = member.get(value);
        if (memberValue != null) {
          initialData.put(
              member.getName(), memberType.isEnum() ? memberValue.toString() : memberValue);
        }
      }
    } catch (Exception ignored) {
      // best effort — an unseedable island still works, it just starts without host context
    }
  }

  /**
   * Best-effort retrieval of the orchestrator's declared actions without rendering it. They are
   * asked for AS THE MEDIATOR this wrapper is: a crud advertises by the view being drawn (its
   * mediator claims what bubbles up from its list and its record), and asked with none it answered
   * nothing — so the wrapper claimed nothing and a bulk action of an embedded list was dropped by
   * the browser without a word.
   */
  private static List<Action> orchestratorActions(Class<?> type, HttpRequest httpRequest) {
    try {
      var instance =
          io.mateu.core.infra.declarative.orchestrators.crud.CapabilityCrud.bridgeIfNeeded(
              instantiate(type));
      if (instance instanceof ActionSupplier actionSupplier) {
        return asMediator(httpRequest, () -> actionSupplier.actions(httpRequest));
      }
    } catch (Exception ignored) {
      // fall through to the wildcard default below
    }
    return List.of(Action.builder().id("*").build());
  }

  /** Runs {@code work} with the request marked as a mediator's, and leaves it as it was. */
  private static <T> T asMediator(HttpRequest httpRequest, java.util.function.Supplier<T> work) {
    var views = new String[] {"mediator", "list", "view"};
    var before = new Object[views.length];
    for (int i = 0; i < views.length; i++) {
      before[i] = httpRequest.getAttribute(views[i]);
      httpRequest.setAttribute(views[i], i == 0 ? true : null);
    }
    try {
      return work.get();
    } finally {
      for (int i = 0; i < views.length; i++) {
        httpRequest.setAttribute(views[i], before[i]);
      }
    }
  }

  private static Object instantiate(Class<?> type) throws Exception {
    try {
      var bean = MateuBeanProvider.getBean(type);
      if (bean != null) {
        return bean;
      }
    } catch (Exception ignored) {
      // not a managed bean — fall back to a plain no-arg instance
    }
    var constructor = type.getDeclaredConstructor();
    constructor.setAccessible(true);
    return constructor.newInstance();
  }

  /** The route a list has of its own, with no slash around it, or "". */
  static String homeOf(Class<?> type) {
    var route = routeOf(type);
    return (route.isEmpty() ? registryRouteOf(type) : route).replaceAll("^/+|/+$", "");
  }

  private static String routeOf(Class<?> type) {
    if (type.isAnnotationPresent(UI.class)) {
      return type.getAnnotation(UI.class).value();
    }
    return "";
  }

  /** A container's runtime subclass ({@code Foo$$SpringCGLIB$$0}) stands for the class it wraps. */
  static Class<?> userClassOf(Class<?> type) {
    var c = type;
    while (c != null
        && c.getName().contains("$$")
        && c.getSuperclass() != null
        && c.getSuperclass() != Object.class) {
      c = c.getSuperclass();
    }
    return c == null ? type : c;
  }

  private EmbeddedOrchestratorFieldBuilder() {}
}
