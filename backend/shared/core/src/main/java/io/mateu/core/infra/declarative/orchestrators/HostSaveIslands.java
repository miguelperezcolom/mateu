package io.mateu.core.infra.declarative.orchestrators;

import io.mateu.core.application.runaction.RunActionCommand;
import io.mateu.core.domain.RequestOverride;
import io.mateu.core.infra.declarative.orchestrators.editableview.AutoEditableView;
import io.mateu.core.infra.declarative.orchestrators.editableview.EditableView;
import io.mateu.core.infra.reflection.read.FieldByNameProvider;
import io.mateu.dtos.RunActionRqDto;
import io.mateu.uidl.interfaces.HttpRequest;
import io.mateu.uidl.interfaces.MateuInstanceFactory;
import java.lang.reflect.Field;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.function.Supplier;
import lombok.extern.slf4j.Slf4j;

/**
 * One edit state across levels (design/backoffice-components.md A2/A5): islands that take part in
 * their HOST's save post their state with the host's validated actions, under {@code
 * componentState._islands.<key>} — the key being the island field's path in the host's state
 * ({@code conditions-allotment}). Two kinds, told apart by the field the key names:
 *
 * <ul>
 *   <li>a <b>level</b> — a nested form drawn as a lazy island ({@code @Tab(load = ON_OPEN)}): its
 *       state IS part of the host's, so it is merged into the host's state under that path before
 *       the host is built ({@link #mergeLevels});
 *   <li>an <b>orchestrator</b> island — an {@code EditableView} field marked
 *       {@code @Inline(participatesInHostSave = true)}: it owns its persistence, so it is saved,
 *       with its posted state, right before the host's validated action runs ({@link
 *       #saveIslands}). A refusal there stops the host's save.
 * </ul>
 */
@Slf4j
public final class HostSaveIslands {

  /** The component-state key carrying the islands' states. */
  public static final String ISLANDS = "_islands";

  /** The request attribute holding the islands as they were posted, the levels among them. */
  private static final String POSTED = "_mateuPostedIslands";

  /** The marker an island wrapper carries in its initialData / route: the key it posts under. */
  public static final String HOST_SAVE_MARKER = "_hostSave";

  private HostSaveIslands() {}

  /**
   * The command with every LEVEL island's state merged into the host's under its path (the
   * flattened keys of that path dropped, so the island's values win), and {@code _islands} left
   * with the orchestrator islands only. Unchanged when nothing was posted.
   */
  @SuppressWarnings("unchecked")
  public static RunActionCommand mergeLevels(RunActionCommand command) {
    var state = command.componentState();
    if (state == null || !(state.get(ISLANDS) instanceof Map<?, ?> islands) || islands.isEmpty()) {
      return command;
    }
    if (command.httpRequest() != null) {
      command.httpRequest().setAttribute(POSTED, islands);
    }
    var hostType = typeOf(command.serverSideType());
    var merged = new LinkedHashMap<String, Object>(state);
    merged.remove(ISLANDS);
    var orchestrators = new LinkedHashMap<String, Object>();
    for (var entry : islands.entrySet()) {
      if (!(entry.getKey() instanceof String key)
          || key.isBlank()
          || !(entry.getValue() instanceof Map<?, ?> islandState)) {
        continue;
      }
      var field = hostType == null ? null : fieldAt(hostType, key);
      if (field == null) {
        log.debug("Dropped the state of an island the host does not hold: {}", key);
        continue;
      }
      if (MultiView.class.isAssignableFrom(field.getType())) {
        orchestrators.put(key, islandState);
        continue;
      }
      merged.keySet().removeIf(k -> k.equals(key) || k.startsWith(key + "-"));
      merged.put(key, dataOf((Map<String, Object>) islandState));
    }
    if (!orchestrators.isEmpty()) {
      merged.put(ISLANDS, orchestrators);
    }
    var httpRequest = command.httpRequest();
    if (httpRequest != null && httpRequest.runActionRq() != null) {
      httpRequest =
          RequestOverride.withRunActionRq(
              httpRequest, RequestOverride.copy(httpRequest.runActionRq(), merged, null));
    }
    return new RunActionCommand(
        command.baseUrl(),
        command.uiId(),
        command.route(),
        command.consumedRoute(),
        command.actionId(),
        merged,
        command.appState(),
        command.initiatorComponentId(),
        httpRequest,
        command.serverSideType(),
        command.serverSideComponentRoute());
  }

  /**
   * Saves every orchestrator island posted with this host action (an {@code EditableView}
   * participating in the host's save), each with its own posted state, as its own Save button
   * would. Runs before the host's action; a refusal stops it there.
   */
  @SuppressWarnings("unchecked")
  public static void saveIslands(Object host, HttpRequest httpRequest) {
    if (host == null || httpRequest == null || httpRequest.runActionRq() == null) {
      return;
    }
    var state = httpRequest.runActionRq().componentState();
    if (state == null || !(state.get(ISLANDS) instanceof Map<?, ?> islands)) {
      return;
    }
    var saves = new ArrayList<Runnable>();
    for (var entry : islands.entrySet()) {
      if (!(entry.getKey() instanceof String key)
          || !(entry.getValue() instanceof Map<?, ?> posted)) {
        continue;
      }
      var field = fieldAt(host.getClass(), key);
      if (field == null || !EditableView.class.isAssignableFrom(field.getType())) {
        continue;
      }
      var participates =
          io.mateu.core.infra.reflection.MetaAnnotations.find(
              field, io.mateu.uidl.annotations.Inline.class);
      if (participates == null || !participates.participatesInHostSave()) {
        // only an island its host declared may be saved through the host
        throw new io.mateu.core.application.security.MateuForbiddenException(
            "island does not take part in the host's save: " + key);
      }
      var islandState = (Map<String, Object>) posted;
      RunActionRqDto rq =
          RequestOverride.copy(
              httpRequest.runActionRq(), islandState, Map.of("initiatorState", islandState));
      var islandRequest = RequestOverride.withRunActionRq(httpRequest, rq);
      // what the host fixed for the island comes from its seal, as in the island's own requests
      var guard = io.mateu.core.domain.out.componentmapper.ScopeSeals.guardOf(httpRequest);
      guard = guard == null ? null : guard.forState(islandState);
      var itsGuard = guard;
      // one that is refused, or whose page is too old, stops the others too: none is saved
      var its =
          guard == null ? islandState : guard.stateFor(field.getType().getName(), islandState);
      saves.add(
          () -> {
            var island =
                (EditableView<?, ?>)
                    MateuInstanceFactory.newInstance(field.getType(), its, islandRequest);
            if (itsGuard != null) {
              itsGuard.enforce(island, field.getType());
            }
            island.handleAction("save", islandRequest);
          });
    }
    saves.forEach(Runnable::run);
  }

  /**
   * An island posted with this action: the field of {@code host} it is ({@code key}), and what its
   * user edits, as {@code request} — the island's own — has it.
   */
  public record Posted(
      String key, Class<?> type, Supplier<Object> edited, HttpRequest request, boolean level) {}

  /** The islands whose values this action would keep, levels and orchestrators. */
  @SuppressWarnings("unchecked")
  public static List<Posted> postedWith(Object host, HttpRequest httpRequest) {
    if (host == null
        || httpRequest == null
        || httpRequest.runActionRq() == null
        || !(httpRequest.getAttribute(POSTED) instanceof Map<?, ?> islands)) {
      return List.of();
    }
    return postedWith(host.getClass(), islands, httpRequest);
  }

  /** Those of {@code islands} a host of {@code hostType} holds. */
  @SuppressWarnings("unchecked")
  public static List<Posted> postedWith(
      Class<?> hostType, Map<?, ?> islands, HttpRequest httpRequest) {
    var out = new ArrayList<Posted>();
    for (var entry : islands.entrySet()) {
      if (!(entry.getKey() instanceof String key)
          || !(entry.getValue() instanceof Map<?, ?> posted)) {
        continue;
      }
      var field = fieldAt(hostType, key);
      if (field == null) {
        continue;
      }
      var state = (Map<String, Object>) posted;
      var request =
          RequestOverride.withRunActionRq(
              httpRequest,
              RequestOverride.copy(
                  httpRequest.runActionRq(), state, Map.of("initiatorState", state)));
      Supplier<Object> made =
          () -> MateuInstanceFactory.newInstance(field.getType(), state, request);
      if (EditableView.class.isAssignableFrom(field.getType())) {
        out.add(
            new Posted(
                key,
                editorOf(field.getType()),
                () -> ((EditableView<?, ?>) made.get()).editor(request),
                request,
                false));
      } else if (!MultiView.class.isAssignableFrom(field.getType())) {
        out.add(new Posted(key, field.getType(), made, request, true));
      }
    }
    return out;
  }

  /** What an editable view edits, as it declares it. */
  public static Class<?> editorOf(Class<?> view) {
    if (AutoEditableView.class.isAssignableFrom(view)) {
      return AutoEditableView.entityClassOf(view);
    }
    try {
      return view.getMethod("editor", HttpRequest.class).getReturnType();
    } catch (NoSuchMethodException e) {
      return Object.class;
    }
  }

  /** The island's own values: its markers and the framework's private keys left behind. */
  private static Map<String, Object> dataOf(Map<String, Object> islandState) {
    var data = new LinkedHashMap<String, Object>();
    islandState.forEach(
        (k, v) -> {
          if (k != null && !k.startsWith("_")) {
            data.put(k, v);
          }
        });
    return data;
  }

  /** The field a dash path names ({@code conditions-allotment}), walking the nested forms. */
  static Field fieldAt(Class<?> type, String path) {
    List<String> segments = List.of(path.split("-"));
    Class<?> current = type;
    Field field = null;
    for (var segment : segments) {
      if (current == null || segment.isEmpty()) {
        return null;
      }
      field = FieldByNameProvider.getFieldByName(current, segment);
      if (field == null || java.lang.reflect.Modifier.isStatic(field.getModifiers())) {
        return null;
      }
      current = field.getType();
    }
    return field;
  }

  private static Class<?> typeOf(String className) {
    if (className == null || className.isBlank()) {
      return null;
    }
    try {
      var loader = Thread.currentThread().getContextClassLoader();
      return Class.forName(
          className, false, loader != null ? loader : HostSaveIslands.class.getClassLoader());
    } catch (Throwable t) {
      return null;
    }
  }
}
