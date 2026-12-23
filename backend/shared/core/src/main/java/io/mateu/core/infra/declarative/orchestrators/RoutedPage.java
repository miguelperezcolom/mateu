package io.mateu.core.infra.declarative.orchestrators;

import io.mateu.core.domain.out.componentmapper.EmbeddedOrchestratorFieldBuilder;
import io.mateu.uidl.annotations.Internal;
import io.mateu.uidl.interfaces.HttpRequest;
import java.util.LinkedHashMap;
import java.util.Map;

/**
 * Where a crud's routed record page ({@code view}, {@code edit}, {@code new}) lives on the client:
 * its component id and consumed route, carried in the page's own state.
 *
 * <p>The page's buttons (an editor's {@code @Button}, a {@code @ViewToolbarButton}) bubble to an
 * ancestor, and the request names THAT ancestor (its id as {@code initiatorComponentId}), with the
 * page's state as {@code parameters.initiatorState}. The ancestor depends on how the crud is hosted
 * — its app's home (the crud's own mediator), a menu entry of another app (the app itself), … — and
 * the page's id cannot be derived from it: deriving it ({@code "ux_" + ancestor − "_app" +
 * "_cs_edit"}) only matched the first shape, so in an app with a menu the answer targeted a
 * component that does not exist and the form never showed it. The page's state travels with every
 * one of those actions, so the page says itself where it is.
 */
@Internal
public final class RoutedPage {

  /** The page's component id, in its state. */
  public static final String ID_KEY = "_pageId";

  /** The page's consumed route, in its state. */
  public static final String ROUTE_KEY = "_pageRoute";

  /**
   * The id of the record a {@code view} / {@code edit} page shows, in its state. The page's model
   * need not have a field holding it (a crud's view class is often a card without the id: {@code
   * CustomerCard(name, email…)}), and the page's own route is the crud's — so its Edit, opened from
   * a row, went to {@code <crud>/null/edit}.
   */
  public static final String RECORD_KEY = "_recordId";

  /** Request attribute the record page resolvers set to the id of the record they render. */
  public static final String RECORD_ATTRIBUTE = "mateu.routedPage.recordId";

  /**
   * What the host page fixes of the crud embedded in it (a {@code @Subresource}'s context: {@code
   * {bookingId: 7}}), in the state of the crud's own pages. The page's model has no such field, so
   * its Create reached a crud that no longer knew which record it belongs to, and Cancel lost the
   * page's scope.
   */
  public static final String SCOPE_KEY = "_pageScope";

  private RoutedPage() {}

  /** The routed views whose page carries its whereabouts. */
  static boolean tracks(String viewName) {
    return "view".equals(viewName) || "edit".equals(viewName) || "new".equals(viewName);
  }

  /** The page state with its id and route added (a copy: the original may be the user's map). */
  @SuppressWarnings("unchecked")
  static Object stamp(Object state, String pageId, String consumedRoute) {
    return stamp(state, pageId, consumedRoute, null);
  }

  /** {@link #stamp(Object, String, String)} plus the id of the record the page shows, if known. */
  @SuppressWarnings("unchecked")
  static Object stamp(Object state, String pageId, String consumedRoute, String recordId) {
    if (state != null && !(state instanceof Map<?, ?>)) {
      return state;
    }
    var stamped = new LinkedHashMap<String, Object>();
    if (state != null) {
      stamped.putAll((Map<String, Object>) state);
    }
    stamped.put(ID_KEY, pageId);
    stamped.put(ROUTE_KEY, consumedRoute);
    if (recordId != null && !recordId.isEmpty()) {
      stamped.put(RECORD_KEY, recordId);
    }
    return stamped;
  }

  /** The state of a page of a crud EMBEDDED in another page: that it is, and its scope. */
  @SuppressWarnings("unchecked")
  static Object stampEmbedded(Object state, HttpRequest httpRequest) {
    if (!(state instanceof Map<?, ?>)
        || !EmbeddedOrchestratorFieldBuilder.isEmbeddedRequest(httpRequest)) {
      return state;
    }
    var stamped = new LinkedHashMap<>((Map<String, Object>) state);
    stamped.put(EmbeddedOrchestratorFieldBuilder.EMBEDDED_MARKER, "1");
    var sent = httpRequest.runActionRq().componentState();
    var scope = new LinkedHashMap<String, Object>();
    if (sent != null && sent.get(SCOPE_KEY) instanceof Map<?, ?> carried) {
      // the page drawn again by one of its own buttons
      scope.putAll((Map<String, Object>) carried);
    }
    for (var name : EmbeddedOrchestratorFieldBuilder.scopeOf(httpRequest)) {
      if (sent != null && sent.get(name) != null) {
        scope.putIfAbsent(name, sent.get(name));
      }
    }
    if (!scope.isEmpty()) {
      stamped.put(SCOPE_KEY, scope);
    }
    // the seal of what its page fixes travels with each of its pages: the next request is checked
    // against it (ScopeSeals), whichever route the client sends it with
    var rq = httpRequest.runActionRq();
    var seal =
        io.mateu.core.domain.out.componentmapper.ScopeSeals.tokenOf(
            rq.route(), rq.serverSideComponentRoute(), sent);
    if (seal != null) {
      stamped.put(io.mateu.core.domain.out.componentmapper.ScopeSeals.SEAL_MARKER, seal);
    }
    return stamped;
  }

  /** The state a crud is built from, with the scope its page carries ({@link #SCOPE_KEY}). */
  @SuppressWarnings("unchecked")
  public static Map<String, Object> withScope(Map<String, Object> state) {
    if (state == null || !(state.get(SCOPE_KEY) instanceof Map<?, ?> scope)) {
      return state;
    }
    var scoped = new LinkedHashMap<>(state);
    scoped.putAll((Map<String, Object>) scope);
    return scoped;
  }

  /** The id of the routed page that sent this action, or null when the page did not say. */
  public static String id(HttpRequest httpRequest) {
    return read(httpRequest, ID_KEY);
  }

  /** The consumed route of the routed page that sent this action, or null. */
  public static String route(HttpRequest httpRequest) {
    return read(httpRequest, ROUTE_KEY);
  }

  /** The id of the record the page that sent this action shows, or null when it did not say. */
  public static String recordId(HttpRequest httpRequest) {
    return read(httpRequest, RECORD_KEY);
  }

  /** The state without the page's whereabouts — what the app's own code reads. */
  public static Map<String, Object> without(Map<String, Object> state) {
    if (state == null
        || (!state.containsKey(ID_KEY)
            && !state.containsKey(ROUTE_KEY)
            && !state.containsKey(RECORD_KEY)
            && !state.containsKey(SCOPE_KEY)
            && !state.containsKey(
                io.mateu.core.domain.out.componentmapper.ScopeSeals.SEAL_MARKER))) {
      return state;
    }
    var clean = new LinkedHashMap<>(state);
    clean.remove(ID_KEY);
    clean.remove(ROUTE_KEY);
    clean.remove(RECORD_KEY);
    clean.remove(SCOPE_KEY);
    clean.remove(io.mateu.core.domain.out.componentmapper.ScopeSeals.SEAL_MARKER);
    clean.remove(EmbeddedOrchestratorFieldBuilder.EMBEDDED_MARKER);
    return clean;
  }

  private static String read(HttpRequest httpRequest, String key) {
    var rq = httpRequest.runActionRq();
    if (rq == null) {
      return null;
    }
    if (rq.parameters() != null && rq.parameters().get("initiatorState") instanceof Map<?, ?> s) {
      return s.get(key) instanceof String value && !value.isEmpty() ? value : null;
    }
    // a direct (non-bubbled) action carries the page's state as the component state
    return rq.componentState() != null && rq.componentState().get(key) instanceof String value
        ? value
        : null;
  }
}
