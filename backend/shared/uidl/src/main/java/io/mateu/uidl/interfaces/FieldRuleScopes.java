package io.mateu.uidl.interfaces;

import io.mateu.uidl.annotations.Experimental;
import java.util.ArrayList;
import java.util.List;

/**
 * The scope chain of a request for the field rules a {@link FieldOverrideStore} holds: opaque scope
 * keys, MOST GENERAL FIRST — {@code ["global", "region:NORTH", "site:BCN", "user:ann"]}. Mateu does
 * not know what a region or a site is, so the app says; register one as a bean.
 *
 * <p>With no bean (or none answering a non-empty list) the chain is {@code ["global"]}, plus {@code
 * user:<name>} when the host authenticated somebody. {@link #fromAppContext} builds the usual chain
 * from the {@code @AppContext} values on the request.
 */
@Experimental("field rules by scope (since 3.4)")
public interface FieldRuleScopes {

  /** The scope every chain starts with. */
  String GLOBAL = "global";

  /** The scope chain of this request, most general first; empty or null = not answered. */
  List<String> scopeChain(HttpRequest httpRequest);

  /**
   * {@code global}, then {@code <name>:<value>} for each of {@code appContextFields} that has a
   * value on this request ({@code httpRequest.appContext(name)}), in the order given, then {@code
   * user:<principal name>} when somebody is authenticated: {@code fromAppContext(rq, "region",
   * "site")} → {@code ["global", "region:NORTH", "site:BCN", "user:ann"]}.
   */
  static List<String> fromAppContext(HttpRequest httpRequest, String... appContextFields) {
    var chain = new ArrayList<String>();
    chain.add(GLOBAL);
    if (httpRequest != null && appContextFields != null) {
      for (var name : appContextFields) {
        var value = httpRequest.appContext(name);
        if (value != null && !String.valueOf(value).isBlank()) {
          chain.add(name + ":" + value);
        }
      }
    }
    var user = userScope(httpRequest);
    if (user != null) {
      chain.add(user);
    }
    return chain;
  }

  /** The chain Mateu uses when the app supplies none: {@code global} (+ {@code user:<name>}). */
  static List<String> defaultChain(HttpRequest httpRequest) {
    return fromAppContext(httpRequest);
  }

  /** {@code user:<principal name>}, or null when nobody is authenticated. */
  static String userScope(HttpRequest httpRequest) {
    if (httpRequest == null) {
      return null;
    }
    try {
      var principal = httpRequest.getUserPrincipal();
      var name = principal != null ? principal.getName() : null;
      return name == null || name.isBlank() ? null : "user:" + name;
    } catch (RuntimeException e) {
      return null;
    }
  }
}
