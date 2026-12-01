package com.example.datacatalog.ui;

import io.mateu.uidl.fluent.AppShell;
import io.mateu.uidl.fluent.AppVariant;
import io.mateu.uidl.fluent.Component;

/**
 * Mounts a routed view as an INDEPENDENT island inside a host page: the frontend gives it its own
 * {@code <mateu-ux>} bound to the route, so it loads and acts on its own (search, paging,
 * selection, toolbar) without re-rendering the host. A new route mounts a fresh island.
 */
final class Island {

  static Component of(String route, Class<?> type) {
    var marked = route + (route.contains("?") ? "&" : "?") + "_embeddedMediator=1";
    return AppShell.builder()
        .clientSideComponentId("island" + route.replaceAll("[^A-Za-z0-9]", "_"))
        .serverSideType(type.getName())
        .homeServerSideType(type.getName())
        .homeRoute(marked)
        .homeConsumedRoute(route)
        .homeBaseUrl("")
        .route(route)
        .variant(AppVariant.MEDIATOR)
        .style("flex: 1 1 0; min-width: 0;")
        .build();
  }

  private Island() {}
}
