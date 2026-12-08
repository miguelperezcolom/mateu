package io.mateu.core.infra.declarative.orchestrators;

import io.mateu.uidl.annotations.Internal;
import io.mateu.uidl.interfaces.HttpRequest;
import java.net.URLDecoder;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;

/**
 * The selection of a page that selects in place (CollectionDetail's item, GeneralOverview's record)
 * kept in the page's URL as a query parameter — {@code /hotels?item=h2} — so a reload, a shared
 * link or Back/forward land on the same selection, as the YAML {@code CollectionDetailPage}
 * template does with its route.
 *
 * <p>Selecting pushes the URL ({@code PushStateToHistory}, one history entry per selection); a
 * route LOAD reads it back — the URL is what the browser loads on a reload, a deep link and
 * Back/forward. No parameter leaves the page as it was (whatever the state says).
 */
@Internal
public final class SelectionInUrl {

  private SelectionInUrl() {}

  /** Whether the request is a route load (the browser asking for the page), not an action. */
  public static boolean isLoad(HttpRequest httpRequest) {
    if (httpRequest == null || httpRequest.runActionRq() == null) {
      return false;
    }
    var actionId = httpRequest.runActionRq().actionId();
    return actionId == null || actionId.isBlank() || "__load__".equals(actionId);
  }

  /**
   * The value of query parameter {@code name} of the page's URL: the request's own query (what an
   * adapter reads off {@code /mateu/v3/sync/<route>?…}), else the query the route carries.
   */
  public static String fromUrl(HttpRequest httpRequest, String name) {
    if (httpRequest == null) {
      return null;
    }
    try {
      var value = httpRequest.getParameterValue(name);
      if (value != null && !value.isBlank()) {
        return value;
      }
    } catch (RuntimeException ignored) {
      // an adapter without a query: the route's is read below
    }
    var rq = httpRequest.runActionRq();
    var route = rq == null ? null : rq.route();
    if (route == null) {
      return null;
    }
    var at = route.indexOf('?');
    if (at < 0) {
      return null;
    }
    for (var pair : route.substring(at + 1).split("&")) {
      var eq = pair.indexOf('=');
      var key = decode(eq < 0 ? pair : pair.substring(0, eq));
      if (name.equals(key)) {
        var value = eq < 0 ? "" : decode(pair.substring(eq + 1));
        return value.isBlank() ? null : value;
      }
    }
    return null;
  }

  /**
   * The page's URL with {@code name} set to {@code value} (removed when null), every other query
   * parameter kept as it was.
   */
  public static String urlWith(HttpRequest httpRequest, String name, String value) {
    var rq = httpRequest == null ? null : httpRequest.runActionRq();
    var route = rq == null || rq.route() == null ? "" : rq.route();
    var at = route.indexOf('?');
    var path = at < 0 ? route : route.substring(0, at);
    var kept = new ArrayList<String>();
    if (at >= 0) {
      for (var pair : route.substring(at + 1).split("&")) {
        if (pair.isEmpty()) {
          continue;
        }
        var eq = pair.indexOf('=');
        if (!name.equals(decode(eq < 0 ? pair : pair.substring(0, eq)))) {
          kept.add(pair);
        }
      }
    }
    if (value != null) {
      kept.add(encode(name) + "=" + encode(value));
    }
    return kept.isEmpty() ? path : path + "?" + String.join("&", kept);
  }

  /**
   * Has the answer of the action being served write the selection into the page's URL — a {@code
   * PushStateToHistory} command, through the request's {@code updateUrl} (so the action keeps
   * answering the page itself, and with it the window title).
   */
  public static void pushWith(HttpRequest httpRequest, String name, String value) {
    if (httpRequest != null) {
      httpRequest.setAttribute("updateUrl", urlWith(httpRequest, name, value));
    }
  }

  private static String encode(String text) {
    return URLEncoder.encode(text, StandardCharsets.UTF_8).replace("+", "%20");
  }

  private static String decode(String text) {
    try {
      return URLDecoder.decode(text, StandardCharsets.UTF_8);
    } catch (IllegalArgumentException e) {
      return text;
    }
  }
}
