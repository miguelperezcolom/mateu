package com.example.datacatalog.ui;

import io.mateu.uidl.data.EmbeddedChrome;
import io.mateu.uidl.data.MicroFrontend;
import io.mateu.uidl.fluent.Component;

/**
 * Mounts a routed view of this same app as an INDEPENDENT island inside a page — a {@link
 * MicroFrontend} with no base url (same origin), which every renderer draws: it loads and acts on
 * its own (search, paging, selection, toolbar) without re-rendering the page around it.
 */
final class Island {

  /** The view at {@code route}, with the chrome it keeps of its own page header. */
  static Component of(String route, Class<?> type, EmbeddedChrome chrome) {
    return MicroFrontend.builder()
        .baseUrl("")
        .route(route)
        .consumedRoute("")
        .serverSideType(type.getName())
        .chrome(chrome)
        .style("min-width: 0;")
        .build();
  }

  /** A listing island: its title and actions, no breadcrumb of its own. */
  static Component of(String route, Class<?> type) {
    return of(route, type, EmbeddedChrome.PAGE);
  }

  private Island() {}
}
