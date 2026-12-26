package io.mateu.core.application.runaction;

import io.mateu.core.domain.ComponentState;
import io.mateu.core.domain.Records;
import io.mateu.core.domain.load.LoadRules;
import io.mateu.core.domain.out.UiIncrementMapperProvider;
import io.mateu.core.domain.out.fragmentmapper.mappers.LastLook;
import io.mateu.core.domain.out.fragmentmapper.mappers.Loads;
import io.mateu.core.infra.declarative.orchestrators.MultiView;
import io.mateu.core.infra.declarative.orchestrators.crud.Crud;
import io.mateu.core.infra.declarative.orchestrators.crud.routeresolvers.ListRouteResolver;
import io.mateu.dtos.ClientSideComponentDto;
import io.mateu.dtos.CrudlDto;
import io.mateu.dtos.GridColumnDto;
import io.mateu.dtos.GridGroupColumnDto;
import io.mateu.dtos.RestDataSourceDto;
import io.mateu.dtos.ServerSideComponentDto;
import io.mateu.dtos.UIFragmentDto;
import io.mateu.dtos.UIIncrementDto;
import io.mateu.uidl.data.Load;
import io.mateu.uidl.data.RestDataSource;
import io.mateu.uidl.fluent.Component;
import io.mateu.uidl.interfaces.HttpRequest;
import io.mateu.uidl.interfaces.Listing;
import io.mateu.uidl.interfaces.ReactiveListing;
import java.util.ArrayList;
import java.util.Collection;
import java.util.IdentityHashMap;
import java.util.List;
import java.util.Map;
import java.util.stream.Stream;
import reactor.core.publisher.Mono;

/**
 * What loads after the page, as THIS caller would be drawn it NOW. Every request for a part or a
 * cell is answered from here, never from what the page showed once: the page is drawn again for the
 * caller, and what is not in it is not theirs to ask for.
 */
final class DrawnLoads {

  /** A part of the page, with the load its author wrote. */
  record Part(String id, Load load, boolean repeated) {

    /** What is wrong with it; null when nothing is. */
    String problem() {
      return repeated ? "Two parts have the id " + id + "." : Loads.problemOf(load, false, id);
    }
  }

  /** A column of one of the page's listings, with the load its author wrote. */
  record Column(String listingId, String columnId, RestDataSourceDto rows, Load load) {

    String sourceId() {
      return listingId + "." + columnId;
    }

    /** Whether its cells carry a seal: the server calls their source, and has the rows. */
    boolean sealed() {
      if (!Loads.proxied(load) || Loads.problemOf(load, true, columnId) != null) {
        return false;
      }
      return rowsAreTheServers();
    }

    /** The rows come from the view model, or through this server. */
    boolean rowsAreTheServers() {
      if (rows == null) {
        return true;
      }
      return Loads.resolved(
              RestDataSource.builder().ref(rows.ref()).url(rows.url()).proxy(rows.proxy()).build())
          .proxy();
    }
  }

  private final List<Part> parts = new ArrayList<>();
  private final List<Column> columns = new ArrayList<>();

  private DrawnLoads() {}

  boolean hasParts() {
    return !parts.isEmpty();
  }

  List<Column> columns() {
    return columns;
  }

  Part part(String id) {
    var named = parts.stream().filter(part -> id.equals(part.id())).toList();
    // of two with one id nobody can tell which was asked for: neither is served
    return named.isEmpty() ? null : new Part(id, named.get(0).load(), named.size() > 1);
  }

  Column column(String sourceId) {
    return columns.stream()
        .filter(column -> sourceId.equals(column.sourceId()))
        .findFirst()
        .orElse(null);
  }

  /** The page as it would be drawn now, with every load its author wrote. */
  static Mono<UIIncrementDto> page(
      Object instance, RunActionCommand command, UiIncrementMapperProvider mappers) {
    if (instance instanceof Crud<?, ?, ?, ?, ?, ?> crud) {
      // a crud draws where its pages go, and each is drawn at its route: its cells are its list's
      return Mono.fromSupplier(() -> LastLook.at(listOf(crud, command), command.httpRequest()));
    }
    return mappers
        .get(instance)
        .map(
            instance,
            command.baseUrl(),
            command.route(),
            command.consumedRoute(),
            command.initiatorComponentId(),
            command.httpRequest())
        .map(one -> LastLook.at(one, command.httpRequest()));
  }

  private static UIIncrementDto listOf(Crud<?, ?, ?, ?, ?, ?> crud, RunActionCommand command) {
    var list = new ListRouteResolver().resolve(command.route(), command.httpRequest(), crud);
    var drawn =
        ComponentState.wrap(
            (Component) list.component(),
            crud,
            command.baseUrl(),
            command.route(),
            command.consumedRoute(),
            command.initiatorComponentId(),
            command.httpRequest());
    return UIIncrementDto.builder()
        .fragments(List.of(UIFragmentDto.builder().component(drawn).build()))
        .build();
  }

  /** Those of {@link #page} the caller gets. */
  static Mono<DrawnLoads> of(
      Object instance, RunActionCommand command, UiIncrementMapperProvider mappers) {
    return page(instance, command, mappers)
        .map(one -> in(one, command.httpRequest()))
        .defaultIfEmpty(new DrawnLoads());
  }

  static DrawnLoads in(UIIncrementDto increment, HttpRequest httpRequest) {
    var drawn = new DrawnLoads();
    drawn.collect(LoadLocks.apply(increment, httpRequest), httpRequest);
    return drawn;
  }

  private void collect(UIIncrementDto increment, HttpRequest httpRequest) {
    if (increment == null || increment.fragments() == null) {
      return;
    }
    var seen = new IdentityHashMap<Object, Boolean>();
    for (var fragment : increment.fragments()) {
      if (fragment == null) {
        continue;
      }
      // the view asked for; an island in it is another view, asked for by itself
      if (fragment.component() instanceof ServerSideComponentDto view) {
        seen.put(view, Boolean.TRUE);
        for (var component : Records.components(ServerSideComponentDto.class)) {
          collect(valueOf(component, view), httpRequest, seen);
        }
      } else {
        collect(fragment.component(), httpRequest, seen);
      }
    }
  }

  private void collect(Object node, HttpRequest httpRequest, Map<Object, Boolean> seen) {
    if (node == null
        || node instanceof String
        || node instanceof ServerSideComponentDto
        || seen.put(node, Boolean.TRUE) != null) {
      return;
    }
    if (node instanceof Collection<?> all) {
      all.forEach(one -> collect(one, httpRequest, seen));
      return;
    }
    if (node instanceof ClientSideComponentDto client) {
      var load = Loads.behind(client.load(), httpRequest);
      if (load != null) {
        parts.add(new Part(client.id(), load, false));
      }
      if (client.metadata() instanceof CrudlDto listing) {
        listing(client.id(), listing, httpRequest);
      }
    }
    var type = node.getClass();
    if (!type.isRecord() || !type.getPackageName().startsWith("io.mateu.dtos")) {
      return;
    }
    for (var component : Records.components(type)) {
      if (!component.getType().isPrimitive()) {
        collect(valueOf(component, node), httpRequest, seen);
      }
    }
  }

  private void listing(String id, CrudlDto listing, HttpRequest httpRequest) {
    columnsOf(listing.columns())
        .forEach(
            column -> {
              var load = Loads.behind(column.load(), httpRequest);
              if (load != null) {
                columns.add(new Column(id, column.id(), listing.rowsSource(), load));
              }
            });
  }

  /** The columns among {@code drawn}, those inside a group of columns too. */
  static Stream<GridColumnDto> columnsOf(Collection<?> drawn) {
    return drawn == null
        ? Stream.empty()
        : drawn.stream()
            .filter(ClientSideComponentDto.class::isInstance)
            .map(one -> ((ClientSideComponentDto) one).metadata())
            .flatMap(
                one ->
                    one instanceof GridColumnDto column
                        ? Stream.of(column)
                        : one instanceof GridGroupColumnDto group
                            ? columnsOf(group.columns())
                            : Stream.empty());
  }

  private static Object valueOf(java.lang.reflect.RecordComponent component, Object of) {
    try {
      return component.getAccessor().invoke(of);
    } catch (ReflectiveOperationException e) {
      return null;
    }
  }

  // ── what a column's seal is bound to ──────────────────────────────────────────────────────

  /** The page's own name: its class, or for a page with none, its route says which it is. */
  private static String pageTypeOf(Object instance) {
    return instance instanceof MultiView view
        ? view.serverSideTypeName() // the name the browser knows it by
        : classOf(instance).getName();
  }

  private static Class<?> classOf(Object instance) {
    var type = instance.getClass();
    return type.getName().contains("$$") && type.getSuperclass() != null
        ? type.getSuperclass()
        : type;
  }

  /** The type of the page's rows, the same when a seal is made and when it is opened. */
  static String rowTypeOf(Object instance) {
    if (instance instanceof Listing<?> listing && listing.rowClass() != null) {
      return listing.rowClass().getName();
    }
    if (instance instanceof ReactiveListing<?> listing && listing.rowClass() != null) {
      return listing.rowClass().getName();
    }
    return pageTypeOf(instance) + "#row";
  }

  static String originOf(Object instance, Column column, HttpRequest httpRequest) {
    var source = Loads.resolved(LoadRules.sourceOf(column.load()));
    return LoadRules.columnSealOrigin(
        pageTypeOf(instance),
        routePatternOf(httpRequest),
        column.listingId(),
        column.columnId(),
        source.ref(),
        LoadRules.sourceHash(source));
  }

  private static String routePatternOf(HttpRequest httpRequest) {
    if (httpRequest == null || httpRequest.runActionRq() == null) {
      return "";
    }
    var chain = RouteChains.chainOf(httpRequest.runActionRq().route(), httpRequest);
    return chain.isEmpty() ? "" : String.valueOf(chain.get(chain.size() - 1).entry().route());
  }
}
