package io.mateu.core.application.runaction;

import io.mateu.core.application.security.MateuForbiddenException;
import io.mateu.core.domain.Records;
import io.mateu.core.domain.RequestOverride;
import io.mateu.core.domain.load.LoadRules;
import io.mateu.core.domain.out.UiIncrementMapperProvider;
import io.mateu.core.domain.out.fragmentmapper.mappers.Loads;
import io.mateu.core.infra.declarative.orchestrators.HostSaveIslands;
import io.mateu.dtos.ClientSideComponentDto;
import io.mateu.dtos.CrudlDto;
import io.mateu.dtos.DialogDto;
import io.mateu.dtos.DrawerDto;
import io.mateu.dtos.FormFieldDto;
import io.mateu.dtos.GridColumnDto;
import io.mateu.dtos.NoticeDto;
import io.mateu.dtos.ServerSideComponentDto;
import io.mateu.dtos.UIFragmentDto;
import io.mateu.dtos.UIIncrementDto;
import io.mateu.uidl.UserFacingException;
import io.mateu.uidl.interfaces.HttpRequest;
import java.util.ArrayList;
import java.util.Collection;
import java.util.HashSet;
import java.util.IdentityHashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.regex.Pattern;
import lombok.extern.slf4j.Slf4j;
import reactor.core.publisher.Flux;
import reactor.core.publisher.Mono;

/**
 * What a renderer that does not load parts after the page gets ({@code X-Mateu-Renderer} without
 * {@code loads/1}, or no header): nothing is loaded for it and no load is sent. A part that only
 * shows something is a notice in its place. A form one of whose fields a load fills is a notice
 * WHOLE, buttons and all: what the user could save of it are blanks nobody typed. The same is
 * decided again when an action arrives ({@link #replacesAForm}).
 */
@Slf4j
final class LoadFallback {

  static final String HEADER = "X-Mateu-Renderer";
  static final String NOTICE = "This part isn't available in this version of the app yet.";

  private static final Pattern TOKEN = Pattern.compile("(?:^|\\s)loads/[1-9]\\d*(?=\\s|$)");

  /** What the framework's own record page offers besides showing it. */
  private static final Set<String> VIEW_ACTIONS = Set.of("edit", "cancel-view", "cancel-edit");

  /** What shares a state: a view, a dialog or drawer, or a fragment of neither. */
  private static final class Scope {
    final Object node;
    final Set<String> fields = new HashSet<>();
    final List<ClientSideComponentDto> parts = new ArrayList<>();
    final List<ClientSideComponentDto> listings = new ArrayList<>();
    final Set<String> actions = new HashSet<>();
    boolean editable;

    Scope(Object node) {
      this.node = node;
    }
  }

  private LoadFallback() {}

  /** Whether the renderer says it loads parts after the page. */
  static boolean loadsLater(HttpRequest httpRequest) {
    if (httpRequest == null) {
      return true; // nobody to answer: something the server draws for itself
    }
    var header = headerOf(httpRequest);
    return header != null && TOKEN.matcher(header).find();
  }

  private static String headerOf(HttpRequest httpRequest) {
    try {
      return httpRequest.getHeaderValue(HEADER);
    } catch (RuntimeException unreadable) {
      return null;
    }
  }

  /** {@code increment} as it is sent to the renderer: itself when nothing in it loads. */
  static UIIncrementDto apply(UIIncrementDto increment, RunActionCommand command) {
    var httpRequest = command.httpRequest();
    if (increment == null || loadsLater(httpRequest) || !Loads.drewAny(httpRequest)) {
      return increment;
    }
    var replaced = new IdentityHashMap<Object, List<Object>>();
    for (var scope : scopesOf(increment, httpRequest)) {
      if (isAFormToReplace(scope, httpRequest)) {
        replaced.put(scope.node, List.of(withoutItsForm(scope.node)));
        continue;
      }
      for (var part : scope.parts) {
        replaced.put(
            part,
            List.of(
                new ClientSideComponentDto(
                    notice(NOTICE),
                    part.id(),
                    List.of(),
                    part.style(),
                    part.cssClasses(),
                    part.slot())));
      }
      for (var listing : scope.listings) {
        replaced.put(listing, withoutItsLoads(listing, httpRequest));
      }
    }
    if (replaced.isEmpty()) {
      return increment;
    }
    log.warn(
        "{} has parts that load after the page, which this renderer does not do ({}: {}): it gets"
            + " a notice in their place",
        printable(command.route()),
        HEADER,
        printable(headerOf(httpRequest)));
    return (UIIncrementDto) rewrite(increment, replaced);
  }

  /** Whether a form of {@code increment} would be a notice for such a renderer. */
  static boolean replacesAForm(UIIncrementDto increment, HttpRequest httpRequest) {
    return increment != null
        && Loads.drewAny(httpRequest)
        && scopesOf(increment, httpRequest).stream()
            .anyMatch(scope -> isAFormToReplace(scope, httpRequest));
  }

  // ── what it sends back ────────────────────────────────────────────────────────────────────

  /**
   * Why an action of {@code form} is refused: such a renderer got a notice instead of it. Empty
   * when it did get the form.
   */
  static Mono<String> whyNot(SavedForm form, RunActionCommand command) {
    var known = DeclaredLoads.any(form.type(), command.httpRequest());
    if (!known) {
      return Mono.empty();
    }
    var apart = BlankSaves.apart(command);
    // it is the form that is looked at, not the page that shows the record
    apart.httpRequest().setAttribute("view", null);
    return Mono.defer(() -> form.drawn().apply(apart))
        .filter(drawn -> replacesAForm(drawn, apart.httpRequest()))
        .map(drawn -> NOTICE)
        .onErrorResume(
            error -> {
              if (MateuForbiddenException.find(error) != null
                  || error instanceof UserFacingException) {
                return Mono.error(error);
              }
              log.error(
                  "The form {} of {} could not be drawn to check its parts",
                  form.type().getName(),
                  printable(command.route()),
                  error);
              return DeclaredLoads.of(form.type(), command.httpRequest()) == DeclaredLoads.UNKNOWN
                  ? Mono.empty()
                  : Mono.just(BlankSaves.UNCHECKED);
            });
  }

  /** Whether it runs an action to load a part, which such a renderer never had: nothing runs. */
  static boolean isAnActionLoad(RunActionCommand command) {
    var httpRequest = command.httpRequest();
    return httpRequest != null
        && httpRequest.runActionRq() != null
        && httpRequest.runActionRq().parameters() != null
        && httpRequest.runActionRq().parameters().get("_load") != null
        && !loadsLater(httpRequest);
  }

  /** Whether the request posts islands such a renderer may have got a notice instead of. */
  static boolean postsIslands(RunActionCommand command) {
    return islandsOf(command) != null && !loadsLater(command.httpRequest());
  }

  private static Map<?, ?> islandsOf(RunActionCommand command) {
    return command.httpRequest() != null
            && command.componentState() != null
            && command.componentState().get(HostSaveIslands.ISLANDS) instanceof Map<?, ?> islands
            && !islands.isEmpty()
        ? islands
        : null;
  }

  /**
   * {@code command} without the islands whose form was a notice: the host keeps what it has of
   * them, and none of them is saved.
   */
  static Mono<RunActionCommand> withoutReplacedIslands(
      RunActionCommand command, UiIncrementMapperProvider mappers) {
    var hostType =
        command.serverSideType() == null
            ? null
            : io.mateu.core.application.security.WireTypes.loadWithoutInit(
                command.serverSideType());
    if (hostType == null) {
      return Mono.just(command);
    }
    return Flux.fromIterable(
            HostSaveIslands.postedWith(hostType, islandsOf(command), command.httpRequest()))
        .concatMap(
            island ->
                whyNot(
                        new SavedForm(
                            island.type(),
                            apart -> DrawnLoads.page(island.edited().get(), apart, mappers),
                            true),
                        BlankSaves.of(island, command))
                    .flatMap(
                        why ->
                            NOTICE.equals(why)
                                ? Mono.just(island.key())
                                : Mono.error(new UserFacingException(why))))
        .collectList()
        .map(dropped -> without(command, dropped));
  }

  private static RunActionCommand without(RunActionCommand command, List<String> dropped) {
    if (dropped.isEmpty()) {
      return command;
    }
    var islands = new LinkedHashMap<Object, Object>(islandsOf(command));
    islands.keySet().removeAll(dropped);
    var state = new LinkedHashMap<String, Object>(command.componentState());
    state.remove(HostSaveIslands.ISLANDS);
    if (!islands.isEmpty()) {
      state.put(HostSaveIslands.ISLANDS, islands);
    }
    var httpRequest = command.httpRequest();
    if (httpRequest.runActionRq() != null) {
      httpRequest =
          RequestOverride.withRunActionRq(
              httpRequest, RequestOverride.copy(httpRequest.runActionRq(), state, null));
    }
    return new RunActionCommand(
        command.baseUrl(),
        command.uiId(),
        command.route(),
        command.consumedRoute(),
        command.actionId(),
        state,
        command.appState(),
        command.initiatorComponentId(),
        httpRequest,
        command.serverSideType(),
        command.serverSideComponentRoute());
  }

  /** The rows without what they had for the columns that load: it is a notice that says so. */
  static Map<Object, Object> withoutCells(Map<?, ?> row, List<DrawnLoads.Column> columns) {
    var out = new LinkedHashMap<Object, Object>(row);
    for (var column : columns) {
      blank(out, column.columnId());
    }
    return out;
  }

  private static void blank(Map<Object, Object> row, String path) {
    var dot = path.indexOf('.');
    if (row.containsKey(path) || dot < 0) {
      row.put(path, null);
    } else if (row.get(path.substring(0, dot)) instanceof Map<?, ?> held) {
      var inner = new LinkedHashMap<Object, Object>(held);
      blank(inner, path.substring(dot + 1));
      row.put(path.substring(0, dot), inner);
    }
  }

  private static boolean isAFormToReplace(Scope scope, HttpRequest httpRequest) {
    if (scope.parts.stream()
        .noneMatch(part -> holdsFields(part) || fillsAField(part, scope, httpRequest))) {
      return false;
    }
    // the framework's own page of a record, which only shows it
    return !(Boolean.TRUE.equals(httpRequest.getAttribute("view"))
        && scope.node instanceof ServerSideComponentDto
        && !scope.editable
        && VIEW_ACTIONS.containsAll(scope.actions));
  }

  private static boolean fillsAField(
      ClientSideComponentDto part, Scope scope, HttpRequest httpRequest) {
    return LoadRules.intoOf(Loads.behind(part.load(), httpRequest), part.id()).stream()
        .anyMatch(
            key ->
                scope.fields.stream()
                    .anyMatch(field -> field.equals(key) || field.startsWith(key + "-")));
  }

  /** Whether there is a field in it, whatever it is in. */
  private static boolean holdsFields(Object node) {
    var found = new boolean[1];
    walk(
        node,
        new IdentityHashMap<>(),
        one -> {
          found[0] |= one instanceof FormFieldDto;
          return true;
        });
    return found[0];
  }

  private static List<Scope> scopesOf(UIIncrementDto increment, HttpRequest httpRequest) {
    var scopes = new ArrayList<Scope>();
    if (increment.fragments() != null) {
      var seen = new IdentityHashMap<Object, Boolean>();
      for (var fragment : increment.fragments()) {
        if (fragment != null && fragment.component() != null) {
          collect(fragment.component(), fragment, null, scopes, seen, httpRequest);
        }
      }
    }
    return scopes;
  }

  private static void collect(
      Object root,
      UIFragmentDto fragment,
      Scope outer,
      List<Scope> scopes,
      Map<Object, Boolean> seen,
      HttpRequest httpRequest) {
    var scope = outer;
    if (scope == null) {
      // what replaces a piece of a page: its own, unless it is a view or an overlay by itself
      scope = new Scope(isAScope(root) ? root : fragment);
      scopes.add(scope);
    }
    var in = scope;
    walk(
        root,
        seen,
        node -> {
          if (node != root && isAScope(node)) {
            var inner = new Scope(node);
            scopes.add(inner);
            seen.remove(node);
            collect(node, fragment, inner, scopes, seen, httpRequest);
            return false;
          }
          if (node instanceof FormFieldDto field && field.fieldId() != null) {
            in.fields.add(field.fieldId());
            in.editable |= !field.readOnly();
          }
          if (node instanceof ClientSideComponentDto client) {
            if (Loads.behind(client.load(), httpRequest) != null) {
              in.parts.add(client);
            }
            if (client.metadata() instanceof CrudlDto listing
                && !loadedColumns(listing).isEmpty()) {
              in.listings.add(client);
            }
          }
          if (node instanceof Record record) {
            for (var component : Records.components(record.getClass())) {
              if ("actionId".equals(component.getName())
                  && valueOf(component, record) instanceof String action
                  && !action.isBlank()) {
                in.actions.add(action);
              }
            }
          }
          return true;
        });
  }

  private static boolean isAScope(Object node) {
    return node instanceof ServerSideComponentDto
        || (node instanceof ClientSideComponentDto client
            && (client.metadata() instanceof DialogDto || client.metadata() instanceof DrawerDto));
  }

  // ── what is sent instead ──────────────────────────────────────────────────────────────────

  private static Object withoutItsForm(Object node) {
    if (node instanceof ServerSideComponentDto view) {
      var without = new LinkedHashMap<String, Object>();
      without.put("children", List.of(component(notice(NOTICE))));
      without.put("actions", List.of());
      without.put("triggers", List.of());
      without.put("rules", List.of());
      without.put("validations", List.of());
      without.put("confirmOnNavigationIfDirty", false);
      return Records.with(view, without);
    }
    if (node instanceof UIFragmentDto fragment) {
      return Records.with(fragment, Map.of("component", component(notice(NOTICE))));
    }
    var overlay = (ClientSideComponentDto) node;
    var without = new LinkedHashMap<String, Object>();
    without.put("header", null);
    without.put("content", component(notice(NOTICE)));
    without.put("footer", null);
    var metadata = Records.with(overlay.metadata(), without);
    return Records.with(overlay, Map.of("metadata", metadata, "children", List.of()));
  }

  private static List<GridColumnDto> loadedColumns(CrudlDto listing) {
    if (listing.columns() == null) {
      return List.of();
    }
    return listing.columns().stream()
        .filter(ClientSideComponentDto.class::isInstance)
        .map(one -> ((ClientSideComponentDto) one).metadata())
        .filter(GridColumnDto.class::isInstance)
        .map(GridColumnDto.class::cast)
        .filter(column -> column.load() != null)
        .toList();
  }

  private static List<Object> withoutItsLoads(
      ClientSideComponentDto listing, HttpRequest httpRequest) {
    var out = new ArrayList<Object>();
    var plain = new IdentityHashMap<Object, List<Object>>();
    for (var column : loadedColumns((CrudlDto) listing.metadata())) {
      var without = new LinkedHashMap<String, Object>();
      without.put("load", null);
      plain.put(column, List.of(Records.with(column, without)));
      var name = column.label() == null || column.label().isBlank() ? column.id() : column.label();
      out.add(component(notice(name + " isn't available in this version of the app yet.")));
    }
    out.add(rewrite(listing, plain));
    return out;
  }

  private static NoticeDto notice(String text) {
    return new NoticeDto(text, "info", null, false, null, null, null, false, true, false);
  }

  private static ClientSideComponentDto component(NoticeDto notice) {
    return new ClientSideComponentDto(notice, null, List.of(), "", "", null);
  }

  // ── walking and rebuilding the wire's records ─────────────────────────────────────────────

  private interface Visit {
    /** Whether to go on into it. */
    boolean node(Object node);
  }

  private static void walk(Object node, Map<Object, Boolean> seen, Visit visit) {
    if (node == null || node instanceof String || seen.put(node, Boolean.TRUE) != null) {
      return;
    }
    if (node instanceof Collection<?> all) {
      all.forEach(one -> walk(one, seen, visit));
      return;
    }
    if (!isWireRecord(node) || !visit.node(node)) {
      return;
    }
    for (var component : Records.components(node.getClass())) {
      if (!component.getType().isPrimitive()) {
        walk(valueOf(component, node), seen, visit);
      }
    }
  }

  /** {@code node} with each of the replaced in it by what takes its place. */
  private static Object rewrite(Object node, Map<Object, List<Object>> replaced) {
    if (node == null || node instanceof String) {
      return node;
    }
    if (replaced.get(node) instanceof List<?> instead) {
      return instead.size() == 1
          ? instead.get(0)
          // several in the place of one
          : new ClientSideComponentDto(
              new io.mateu.dtos.DivDto(""),
              null,
              instead.stream().map(io.mateu.dtos.ComponentDto.class::cast).toList(),
              "",
              "",
              null);
    }
    if (node instanceof List<?> items) {
      List<Object> out = null;
      for (var i = 0; i < items.size(); i++) {
        var item = items.get(i);
        List<?> next =
            item != null && replaced.get(item) instanceof List<?> instead
                ? instead
                : java.util.Collections.singletonList(rewrite(item, replaced));
        if (out == null && (next.size() != 1 || next.get(0) != item)) {
          out = new ArrayList<>(items.subList(0, i));
        }
        if (out != null) {
          out.addAll(next);
        }
      }
      return out == null ? node : out;
    }
    if (!isWireRecord(node)) {
      return node;
    }
    Map<String, Object> changed = null;
    for (var component : Records.components(node.getClass())) {
      if (component.getType().isPrimitive()) {
        continue;
      }
      var held = valueOf(component, node);
      var next = rewrite(held, replaced);
      if (next != held) {
        changed = changed == null ? new LinkedHashMap<>() : changed;
        changed.put(component.getName(), next);
      }
    }
    return changed == null ? node : Records.with(node, changed);
  }

  private static boolean isWireRecord(Object node) {
    return node.getClass().isRecord()
        && node.getClass().getPackageName().startsWith("io.mateu.dtos");
  }

  private static Object valueOf(java.lang.reflect.RecordComponent component, Object of) {
    try {
      return component.getAccessor().invoke(of);
    } catch (ReflectiveOperationException e) {
      return null;
    }
  }

  private static String printable(String text) {
    if (text == null) {
      return "none";
    }
    var one = text.replaceAll("[\\r\\n]", " ");
    return one.length() > 200 ? one.substring(0, 200) : one;
  }
}
