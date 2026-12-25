package io.mateu.core.application.runaction;

import io.mateu.uidl.di.BeanProvider;
import io.mateu.uidl.di.MateuBeanProvider;
import io.mateu.uidl.interfaces.RouteResolver;
import io.mateu.uidl.interfaces.RoutedClassProvider;
import java.util.Collection;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Set;
import java.util.function.Function;
import lombok.extern.slf4j.Slf4j;

/**
 * The view classes with a route of their own. MVC and Micronaut say them with a {@link
 * RoutedClassProvider} each; WebFlux, Quarkus and Helidon with a {@link RouteResolver} each. This
 * is the only place that asks the container for them: whoever asked for one kind only would not see
 * the pages of half the adapters.
 */
@Slf4j
public final class RoutedClasses {

  private RoutedClasses() {}

  public static Set<Class<?>> all() {
    return MateuBeanProvider.isInitialized()
        ? all(MateuBeanProvider::getSingletonBeans, MateuBeanProvider::getSingletonBeans)
        : Set.of();
  }

  public static Set<Class<?>> all(BeanProvider container) {
    return all(container::getBeans, container::getBeans);
  }

  /** How many the container has, also those that need a request to say their class. */
  public static int count() {
    return MateuBeanProvider.isInitialized()
        ? beans(MateuBeanProvider::getBeans, RoutedClassProvider.class).size()
            + beans(MateuBeanProvider::getBeans, RouteResolver.class).size()
        : 0;
  }

  private static Set<Class<?>> all(
      Function<Class<RoutedClassProvider>, Collection<RoutedClassProvider>> providers,
      Function<Class<RouteResolver>, Collection<RouteResolver>> resolvers) {
    var out = new LinkedHashSet<Class<?>>();
    for (var provider : beans(providers, RoutedClassProvider.class)) {
      try {
        if (provider.routedClass() != null) {
          out.add(provider.routedClass());
        }
      } catch (RuntimeException | LinkageError e) {
        // a generated one whose class is no longer there
        log.debug("{} does not say its class: {}", provider.getClass().getName(), e.toString());
      }
    }
    for (var resolver : beans(resolvers, RouteResolver.class)) {
      try {
        for (var pattern : resolver.supportedRoutesPatterns()) {
          var type = resolver.resolveRoute(pattern.route(), pattern.parentRoute(), null);
          if (type != null) {
            out.add(type);
          }
        }
      } catch (RuntimeException | LinkageError e) {
        // one that needs the request to answer
        log.debug("{} does not say its classes: {}", resolver.getClass().getName(), e.toString());
      }
    }
    return out;
  }

  private static <T> Collection<T> beans(
      Function<Class<T>, Collection<T>> container, Class<T> type) {
    var beans = container.apply(type);
    return beans == null ? List.of() : beans;
  }
}
