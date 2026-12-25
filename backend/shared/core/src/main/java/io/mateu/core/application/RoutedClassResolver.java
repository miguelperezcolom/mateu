package io.mateu.core.application;

import io.mateu.core.application.runaction.RunActionCommand;
import java.util.Optional;

public interface RoutedClassResolver {

  Optional<ResolvedRoute> resolveAbsolute(String route, RunActionCommand command);

  Optional<ResolvedRoute> resolveApp(String route, RunActionCommand command);

  Optional<ResolvedRoute> resolve(String route, RunActionCommand command);

  /**
   * As {@link #resolve}, also for the classes that WebFlux, Quarkus and Helidon serve with a
   * pre-compiled {@link io.mateu.uidl.interfaces.RouteResolver}: to know which class a route is of,
   * never to choose what is answered. Those adapters answer with their own resolvers, and a page
   * found here first would come with an app around it.
   */
  default Optional<ResolvedRoute> resolveAnyAdapter(String route, RunActionCommand command) {
    return resolve(route, command);
  }

  /**
   * Whether routes.yaml authors this exact route WITHOUT a view model — a definition-only page.
   * Such a route has no class by design, so a shorter prefix's class (the root {@code @UI("")}
   * view) must not answer for it: the definition does.
   */
  default boolean authoredWithoutClass(String route) {
    return false;
  }
}
