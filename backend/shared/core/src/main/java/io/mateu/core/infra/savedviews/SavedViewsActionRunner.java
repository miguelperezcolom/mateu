package io.mateu.core.infra.savedviews;

import io.mateu.core.application.runaction.RunActionCommand;
import io.mateu.core.application.security.MateuForbiddenException;
import io.mateu.core.domain.act.ActionRunner;
import io.mateu.uidl.UserFacingException;
import io.mateu.uidl.data.Data;
import io.mateu.uidl.data.SavedListingView;
import io.mateu.uidl.interfaces.HttpRequest;
import jakarta.inject.Named;
import jakarta.inject.Singleton;
import java.util.HashMap;
import java.util.Map;
import lombok.extern.slf4j.Slf4j;
import reactor.core.publisher.Flux;

/**
 * Saved listing views kept on the server — app-level actions (the smart search bar is the same on
 * every screen), each answering the caller's views of that listing as {@code Data{_savedViews:
 * [{name, values, isDefault}]}}:
 *
 * <ul>
 *   <li>{@code _saved-views-list} {scope}
 *   <li>{@code _saved-views-save} {scope, name, values, isDefault?} — replaces a view of that name
 *   <li>{@code _saved-views-rename} {scope, name, newName} — keeps its values and its star
 *   <li>{@code _saved-views-delete} {scope, name}
 *   <li>{@code _saved-views-default} {scope, name} — the one the listing opens with; no name = none
 * </ul>
 *
 * The owner is ALWAYS the signed-in caller (never a parameter): an anonymous caller, or an app
 * whose views are kept in the browser, is refused (403).
 */
@Slf4j
@Named
@Singleton
public class SavedViewsActionRunner implements ActionRunner {

  public static final String ACTION_PREFIX = "_saved-views-";
  public static final String LIST_ACTION = ACTION_PREFIX + "list";
  public static final String SAVE_ACTION = ACTION_PREFIX + "save";
  public static final String DELETE_ACTION = ACTION_PREFIX + "delete";
  public static final String RENAME_ACTION = ACTION_PREFIX + "rename";
  public static final String DEFAULT_ACTION = ACTION_PREFIX + "default";

  @Override
  public int priority() {
    return 100;
  }

  @Override
  public boolean supports(Object instance, String actionId, HttpRequest httpRequest) {
    return actionId != null && actionId.startsWith(ACTION_PREFIX);
  }

  @Override
  public Flux<?> run(Object instance, RunActionCommand command) {
    var httpRequest = command.httpRequest();
    var owner = SavedViews.ownerOf(httpRequest);
    if (owner == null || !SavedViews.serverStorage()) {
      log.warn("Refused {}: views are not kept on the server for this caller", command.actionId());
      throw new MateuForbiddenException(command.actionId() + ": not available");
    }
    var rq = httpRequest.runActionRq();
    Map<String, Object> parameters =
        rq != null && rq.parameters() != null ? rq.parameters() : new HashMap<>();
    var scope = SavedViews.scopeOf(parameters.get("scope"));
    var store = SavedViews.store();
    switch (command.actionId()) {
      case LIST_ACTION -> {
        // nothing to change
      }
      case SAVE_ACTION -> {
        var name = SavedViews.nameOf(parameters.get("name"));
        var values = SavedViews.valuesOf(parameters.get("values"));
        var existing = store.list(owner, scope);
        var replaces = existing.stream().anyMatch(v -> v != null && name.equals(v.name()));
        if (!replaces && existing.size() >= SavedViews.MAX_VIEWS_PER_LISTING) {
          throw new UserFacingException(
              "This listing has too many saved views. Delete some first.");
        }
        store.save(
            owner,
            scope,
            new SavedListingView(name, values, Boolean.TRUE.equals(parameters.get("isDefault"))));
      }
      case DELETE_ACTION -> store.delete(owner, scope, SavedViews.nameOf(parameters.get("name")));
      case RENAME_ACTION -> {
        var name = SavedViews.nameOf(parameters.get("name"));
        var newName = SavedViews.nameOf(parameters.get("newName"));
        var existing = store.list(owner, scope);
        var view =
            existing.stream()
                .filter(v -> v != null && name.equals(v.name()))
                .findFirst()
                .orElseThrow(() -> new UserFacingException("That view no longer exists."));
        if (!name.equals(newName) && existing.stream().anyMatch(v -> newName.equals(v.name()))) {
          throw new UserFacingException("A view with that name already exists.");
        }
        if (!name.equals(newName)) {
          store.save(owner, scope, new SavedListingView(newName, view.values(), view.preferred()));
          store.delete(owner, scope, name);
          if (view.preferred()) store.setPreferred(owner, scope, newName);
        }
      }
      case DEFAULT_ACTION -> {
        var raw = parameters.get("name");
        var name = raw == null || "".equals(raw) ? null : SavedViews.nameOf(raw);
        if (name != null
            && store.list(owner, scope).stream().noneMatch(v -> name.equals(v.name()))) {
          throw new UserFacingException("That view no longer exists.");
        }
        store.setPreferred(owner, scope, name);
      }
      default ->
          throw io.mateu.core.application.security.ActionMethods.noSuchAction(
              instance != null ? instance.getClass() : Object.class, command.actionId());
    }
    return Flux.just(new Data(Map.of("_savedViews", SavedViews.toWire(store.list(owner, scope)))));
  }
}
