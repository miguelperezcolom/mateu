package io.mateu.core.application.runaction;

import io.mateu.core.domain.FieldAccess;
import io.mateu.core.domain.Records;
import io.mateu.core.domain.load.LoadRules;
import io.mateu.core.domain.out.fragmentmapper.mappers.Loads;
import io.mateu.core.infra.declarative.orchestrators.crud.Crud;
import io.mateu.core.infra.declarative.orchestrators.crud.actionhandlers.PersistActionHandler;
import io.mateu.core.infra.reflection.ClassLoaders;
import io.mateu.core.infra.reflection.read.AllFieldsProvider;
import io.mateu.core.infra.security.ClientLockedFields;
import io.mateu.core.infra.security.PageScope;
import io.mateu.dtos.ActionDto;
import io.mateu.dtos.ClientSideComponentDto;
import io.mateu.dtos.ComponentDto;
import io.mateu.dtos.ConfirmDialogDto;
import io.mateu.dtos.DialogDto;
import io.mateu.dtos.DrawerDto;
import io.mateu.dtos.FormFieldDto;
import io.mateu.dtos.ServerSideComponentDto;
import io.mateu.dtos.UIIncrementDto;
import io.mateu.uidl.interfaces.HttpRequest;
import io.mateu.uidl.interfaces.Listing;
import io.mateu.uidl.interfaces.ReactiveListing;
import java.util.ArrayList;
import java.util.Collection;
import java.util.HashMap;
import java.util.IdentityHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;
import java.util.stream.Collectors;
import lombok.extern.slf4j.Slf4j;

/**
 * A source fills what the page merely shows and what its user can edit, never what a role they lack
 * locks ({@code @ReadOnlyUnless} and its kin, a definition's access keys): that value is the
 * server's to say, and an action's to load. What is read-only for everybody is only shown. A part
 * whose source would fill a locked field is drawn without its load — for the caller it is locked
 * for, and no other.
 *
 * <p>When the part would also fill a field its user CAN edit, that field is left blank with nothing
 * to say so, and a save would write the blank over the stored value: the page's saves are refused
 * for them.
 */
@Slf4j
final class LoadLocks {

  /** A part drawn without its load, in {@code view}; {@code mixed}: it had editable fields too. */
  private record Cut(ServerSideComponentDto view, ClientSideComponentDto part, boolean mixed) {}

  private static final Set<String> WARNED = ConcurrentHashMap.newKeySet();

  private LoadLocks() {}

  /** {@code increment} without the loads that would fill what is locked for the caller. */
  static UIIncrementDto apply(UIIncrementDto increment, HttpRequest httpRequest) {
    var out = increment;
    // a part may hold another: what is cut is replaced whole, and what it holds is looked at next
    for (var cuts = cuts(out, httpRequest); !cuts.isEmpty(); cuts = cuts(out, httpRequest)) {
      var replacements = new IdentityHashMap<ClientSideComponentDto, ComponentDto>();
      for (var cut : cuts) {
        if (WARNED.add(cut.view().serverSideType() + "|" + cut.part().id())) {
          log.warn(
              "invalid_load: the source of '{}' fills fields this user cannot change ({}): load"
                  + " them with an action",
              cut.part().id(),
              LoadRules.intoOf(Loads.behind(cut.part().load(), httpRequest), cut.part().id()));
        }
        replacements.put(cut.part(), cut.part().withLoad(null));
      }
      var without =
          io.mateu.core.application.microfrontends.MicroFrontendTree.withReplaced(
              out, replacements);
      if (without == out) {
        break; // nothing of it can be rebuilt
      }
      out = without;
    }
    return out;
  }

  /**
   * What the part the caller got without its load, though they can edit some of what it fills, is
   * called; null when there is none.
   */
  static String leftBlank(UIIncrementDto increment, HttpRequest httpRequest) {
    return cuts(increment, httpRequest).stream()
        .filter(Cut::mixed)
        .map(cut -> labelOf(cut.part()))
        .findFirst()
        .orElse(null);
  }

  /**
   * Whether {@code actionId} is a save: an action the page validates first, and not one that a part
   * of the page loads with.
   */
  static boolean isSave(UIIncrementDto increment, String actionId, HttpRequest httpRequest) {
    var found = new boolean[1];
    var loads = new boolean[1];
    walk(
        increment.fragments(),
        null,
        new IdentityHashMap<>(),
        (view, node) -> {
          if (node instanceof ActionDto action
              && action.validationRequired()
              && action.id() != null
              && action.id().equals(actionId)) {
            found[0] = true;
          }
          if (node instanceof ClientSideComponentDto part) {
            var load = Loads.behind(part.load(), httpRequest);
            loads[0] |= load != null && actionId.equals(load.action());
          }
        });
    return found[0] && !loads[0];
  }

  private static String labelOf(ClientSideComponentDto part) {
    if (part.metadata() instanceof FormFieldDto field
        && field.label() != null
        && !field.label().isBlank()) {
      return field.label();
    }
    return String.valueOf(part.id());
  }

  private static List<Cut> cuts(UIIncrementDto increment, HttpRequest httpRequest) {
    if (increment == null || httpRequest == null || !Loads.drewAny(httpRequest)) {
      return List.of();
    }
    var fields = new IdentityHashMap<ServerSideComponentDto, Map<String, Boolean>>();
    var parts = new ArrayList<Map.Entry<ServerSideComponentDto, ClientSideComponentDto>>();
    walk(
        increment.fragments(),
        null,
        opened(increment, httpRequest),
        (view, node) -> {
          if (view == null || !(node instanceof ClientSideComponentDto client)) {
            return;
          }
          if (client.metadata() instanceof FormFieldDto field && field.fieldId() != null) {
            fields
                .computeIfAbsent(view, one -> new HashMap<>())
                .merge(field.fieldId(), field.readOnly(), Boolean::logicalOr);
          }
          var load = Loads.behind(client.load(), httpRequest);
          if (load != null && load.source() != null) {
            parts.add(Map.entry(view, client));
          }
        });
    var cuts = new ArrayList<Cut>();
    for (var part : parts) {
      var type = typeOf(part.getKey());
      // whether each has no input, whoever asks
      var shown = new HashMap<>(fields.getOrDefault(part.getKey(), Map.of()));
      if (type != null) {
        PageScope.declaredLocks(type, httpRequest)
            .forEach((key, locked) -> shown.merge(key, locked, Boolean::logicalOr));
      }
      var client = part.getValue();
      var into = LoadRules.intoOf(Loads.behind(client.load(), httpRequest), client.id());
      // a key is a field, or the section that holds it (address: address-street)
      var keys = new LinkedHashSet<String>(into);
      shown.keySet().stream()
          .filter(key -> into.stream().anyMatch(one -> key.startsWith(one + "-")))
          .forEach(keys::add);
      var byRole =
          keys.stream()
              .filter(key -> lockedByRole(type, key, httpRequest))
              .collect(Collectors.toSet());
      // what the page's lists are about is taken from the address or the seal: a value a source put
      // there is only the request's to say, and it would be refused
      var ofItsLists =
          type != null
              && PageScope.feeding(type).stream()
                  .anyMatch(key -> keys.contains(key) && Boolean.TRUE.equals(shown.get(key)));
      if (!byRole.isEmpty() || ofItsLists) {
        cuts.add(
            new Cut(
                part.getKey(),
                client,
                keys.stream()
                    .anyMatch(
                        key -> !byRole.contains(key) && Boolean.FALSE.equals(shown.get(key)))));
      }
    }
    return cuts;
  }

  /**
   * The dialogs and drawers an action opened, which are left as they are: they are not in the page
   * when it is drawn again, so what loads in them through the server is refused, the browser shows
   * it, and does not save the form. Not the drawer of a crud's own form, which is found again.
   */
  private static Map<Object, Boolean> opened(UIIncrementDto increment, HttpRequest httpRequest) {
    var overlays = new IdentityHashMap<Object, Boolean>();
    walk(
        increment.fragments(),
        null,
        new IdentityHashMap<>(),
        (view, node) -> {
          if (node instanceof ClientSideComponentDto client && isOpened(client)) {
            overlays.put(client, Boolean.TRUE);
          }
        });
    for (var overlay : overlays.keySet()) {
      walk(
          overlay,
          null,
          new IdentityHashMap<>(),
          (view, node) -> {
            if (node instanceof ClientSideComponentDto part) {
              var load = Loads.behind(part.load(), httpRequest);
              if (load != null
                  && (load.source() == null || Loads.proxied(load))
                  && WARNED.add("overlay|" + part.id())) {
                log.warn(
                    "load_not_drawn: '{}' is in a dialog or drawer an action returned, where what"
                        + " the server loads is not available",
                    part.id());
              }
            }
          });
    }
    return overlays;
  }

  private static boolean isOpened(ClientSideComponentDto component) {
    return component.metadata() instanceof DialogDto
        || component.metadata() instanceof ConfirmDialogDto
        || (component.metadata() instanceof DrawerDto drawer
            && !PersistActionHandler.DRAWER_ID.equals(drawer.id()));
  }

  /**
   * Whether a source of a page of {@code type} could fill fields its user can edit and fields they
   * cannot: only then is the page drawn before its action runs.
   */
  static boolean mayMix(Class<?> type, HttpRequest httpRequest) {
    if (Listing.class.isAssignableFrom(type)
        || ReactiveListing.class.isAssignableFrom(type)
        || Crud.class.isAssignableFrom(type)) {
      return false; // a listing's cells fill no field
    }
    if (httpRequest.getAttribute(PageScope.LOCKED_ELSEWHERE) instanceof Collection<?> names
        && !names.isEmpty()) {
      return true;
    }
    var locks = PageScope.declaredLocks(type, httpRequest);
    return locks.containsValue(false)
        && (locks.keySet().stream().anyMatch(key -> lockedByRole(type, key, httpRequest))
            || PageScope.feeding(type).stream()
                .anyMatch(key -> Boolean.TRUE.equals(locks.get(key))));
  }

  /**
   * Whether a role the caller lacks keeps them from writing {@code key} ({@code section-field}).
   */
  static boolean lockedByRole(Class<?> type, String key, HttpRequest httpRequest) {
    var path = key.split("-");
    if (httpRequest.getAttribute(PageScope.LOCKED_ELSEWHERE) instanceof Collection<?> names
        && (names.contains(path[0]) || names.contains(key))) {
      return true;
    }
    if (type == null) {
      return false;
    }
    if (ClientLockedFields.lockedFor(type, httpRequest).contains(path[0])) {
      return true;
    }
    var at = type;
    for (var name : path) {
      var field =
          AllFieldsProvider.getAllFields(at).stream()
              .filter(one -> one.getName().equals(name))
              .findFirst()
              .orElse(null);
      if (field == null) {
        return false;
      }
      // asked of the class that holds it: its file may lock what it inherits
      if (!FieldAccess.mayWrite(at, field, httpRequest)) {
        return true;
      }
      at = field.getType();
    }
    return false;
  }

  private static Class<?> typeOf(ServerSideComponentDto view) {
    if (view.serverSideType() == null || view.serverSideType().isBlank()) {
      return null;
    }
    try {
      return ClassLoaders.forName(view.serverSideType());
    } catch (IllegalStateException | LinkageError unknown) {
      return null; // a definition with no class: its fields say it
    }
  }

  private interface Visit {
    void node(ServerSideComponentDto view, Object node);
  }

  private static void walk(
      Object node, ServerSideComponentDto view, Map<Object, Boolean> seen, Visit visit) {
    if (node == null || node instanceof String || seen.put(node, Boolean.TRUE) != null) {
      return;
    }
    if (node instanceof Collection<?> all) {
      all.forEach(one -> walk(one, view, seen, visit));
      return;
    }
    var type = node.getClass();
    if (!type.isRecord() || !type.getPackageName().startsWith("io.mateu.dtos")) {
      return;
    }
    var within = node instanceof ServerSideComponentDto island ? island : view;
    visit.node(within, node);
    for (var component : Records.components(type)) {
      if (component.getType().isPrimitive()) {
        continue;
      }
      try {
        walk(component.getAccessor().invoke(node), within, seen, visit);
      } catch (ReflectiveOperationException e) {
        // an accessor that cannot be read holds no part
      }
    }
  }
}
