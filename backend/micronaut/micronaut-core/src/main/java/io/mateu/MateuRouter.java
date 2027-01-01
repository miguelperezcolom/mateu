package io.mateu;

import io.micronaut.context.annotation.Replaces;
import io.micronaut.http.HttpRequest;
import io.micronaut.web.router.DefaultRouter;
import io.micronaut.web.router.RouteBuilder;
import io.micronaut.web.router.UriRouteMatch;
import io.micronaut.web.router.exceptions.DuplicateRouteException;
import jakarta.inject.Inject;
import jakarta.inject.Singleton;
import java.util.Collection;

/**
 * Micronaut's router, but for one tie it refuses with a 400: the page of {@code @UI("/orders/:id")}
 * ({@code /orders/{id}}) and the deep links of {@code @UI("/orders")} ({@code /orders/{+path}}) are
 * as specific for it. The page wins. Any other request is routed as Micronaut does.
 */
@Singleton
@Replaces(DefaultRouter.class)
public class MateuRouter extends DefaultRouter {

  /** The generated index controllers' catch-all. */
  private static final String DEEP_LINKS = "getIndexAlways";

  @Inject
  public MateuRouter(Collection<RouteBuilder> builders) {
    super(builders);
  }

  @Override
  @SuppressWarnings("unchecked")
  public <T, R> UriRouteMatch<T, R> findClosest(HttpRequest<?> request) {
    try {
      return super.findClosest(request);
    } catch (DuplicateRouteException tie) {
      var others =
          tie.getUriRoutes().stream()
              .filter(
                  match ->
                      !DEEP_LINKS.equals(match.getRouteInfo().getTargetMethod().getMethodName()))
              .toList();
      if (others.size() != 1) {
        throw tie;
      }
      return (UriRouteMatch<T, R>) others.get(0);
    }
  }
}
