package io.mateu.core.testutil;

import io.mateu.core.application.MateuService;
import io.mateu.core.domain.ports.BeanProvider;
import io.mateu.dtos.RunActionRqDto;
import io.mateu.dtos.UIIncrementDto;
import io.mateu.uidl.di.MateuBeanProvider;
import io.mateu.uidl.interfaces.RoutedClassProvider;
import java.util.Collection;
import java.util.List;
import org.springframework.beans.factory.support.AbstractBeanDefinition;
import org.springframework.beans.factory.support.DefaultListableBeanFactory;
import org.springframework.context.ApplicationContext;
import org.springframework.context.annotation.AnnotationConfigApplicationContext;
import org.springframework.context.annotation.ClassPathBeanDefinitionScanner;
import reactor.core.publisher.Flux;

/**
 * In-JVM Mateu backend for integration tests: boots the whole core bean graph (Spring understands
 * the jakarta.inject annotations the framework uses), registers the given fixture classes exactly
 * like the annotation processor's generated {@code RoutedClassProvider}s would, and exposes the
 * same entry point the generated controllers call. A single {@link #sync(String)} therefore
 * exercises route resolution, instance creation, reflective mapping, and DTO serialization — the
 * full server side of a {@code /mateu/v3/sync} request.
 */
public final class TestMateu implements AutoCloseable {

  /**
   * What {@code ctx.scan("io.mateu.core")} finds, read once per JVM: the test class path does not
   * change, and reading it again for every backend was most of the time of the suites that boot one
   * per request. Only the definitions are shared, never a context or a bean: each backend gets its
   * own copies, in the order the scan found them.
   */
  private static final class Core {
    static final DefaultListableBeanFactory DEFINITIONS = scan();

    private static DefaultListableBeanFactory scan() {
      var found = new DefaultListableBeanFactory();
      var scanner = new ClassPathBeanDefinitionScanner(found);
      // the context registers those processors itself
      scanner.setIncludeAnnotationConfig(false);
      scanner.scan("io.mateu.core");
      return found;
    }
  }

  private static void registerCore(AnnotationConfigApplicationContext ctx) {
    for (var name : Core.DEFINITIONS.getBeanDefinitionNames()) {
      // as the scan does, what was registered by hand under the same name stays
      if (!ctx.containsBeanDefinition(name)) {
        ctx.registerBeanDefinition(
            name,
            ((AbstractBeanDefinition) Core.DEFINITIONS.getBeanDefinition(name))
                .cloneBeanDefinition());
      }
    }
  }

  // Not final: close() drops both. Most suites keep their TestMateu in a static field, and a test
  // class stays loaded for the whole surefire JVM, so a closed context still referenced from there
  // keeps its bean definitions and classpath-scan metadata alive. Hundreds of such suites filled a
  // 4.8 GB heap with dead contexts (OutOfMemoryError in mateu-core on smaller runners).
  private AnnotationConfigApplicationContext ctx;
  private MateuService service;

  /**
   * The service the generated controllers call — for tests that drive it directly (the exporter).
   */
  public MateuService service() {
    return service;
  }

  private TestMateu(AnnotationConfigApplicationContext ctx) {
    this.ctx = ctx;
    this.service = ctx.getBean(MateuService.class);
  }

  /**
   * {@code MATEU_TEST_ROUTES=compiled}: every backend here says its classes the way WebFlux,
   * Quarkus and Helidon do, so that the same tests run for them.
   */
  private static final boolean ALWAYS_COMPILED =
      "compiled".equals(System.getenv("MATEU_TEST_ROUTES"));

  private static volatile boolean compiled = ALWAYS_COMPILED;

  /**
   * From now on {@link #withUis} registers the classes as WebFlux, Quarkus and Helidon do. A test
   * class that asks for it gives it back when it ends.
   */
  public static void compiledRoutes(boolean on) {
    compiled = on || ALWAYS_COMPILED;
  }

  /** What the annotation processors of WebFlux, Quarkus and Helidon generate for a mount. */
  private static io.mateu.uidl.interfaces.RouteResolver compiledRoutesOf(Class<?> uiClass) {
    var patterns =
        java.util.Arrays.stream(uiClass.getAnnotationsByType(io.mateu.uidl.annotations.UI.class))
            .map(io.mateu.uidl.annotations.UI::value)
            .map(
                path ->
                    new io.mateu.uidl.interfaces.CompiledRouteValue(
                        path,
                        "_empty",
                        java.util.regex.Pattern.compile(
                            java.util.Arrays.stream(path.split("/"))
                                .map(segment -> segment.startsWith(":") ? ".*" : segment)
                                .collect(java.util.stream.Collectors.joining("/"))),
                        java.util.regex.Pattern.compile("_empty")))
            .toList();
    return new io.mateu.uidl.interfaces.RouteResolver() {
      @Override
      public Class<?> resolveRoute(
          String route, String consumedRoute, io.mateu.uidl.interfaces.HttpRequest httpRequest) {
        return uiClass;
      }

      @Override
      public List<io.mateu.uidl.interfaces.CompiledRouteValue> supportedRoutesPatterns() {
        return patterns;
      }
    };
  }

  /** Boot a backend whose registered routes are the given @UI fixture classes. */
  public static TestMateu withUis(Class<?>... uiClasses) {
    return withUisAndBeans(List.of(), uiClasses);
  }

  /**
   * Same, additionally registering platform beans an adapter would normally contribute (e.g. a
   * ListingExporter for the export actions). Each bean is registered under its concrete class.
   */
  public static TestMateu withUisAndBeans(List<Object> extraBeans, Class<?>... uiClasses) {
    var ctx = new AnnotationConfigApplicationContext();
    for (Object bean : extraBeans) {
      @SuppressWarnings("unchecked")
      var type = (Class<Object>) bean.getClass();
      // primary, so a fake can override a scanned default implementing the same port
      ctx.registerBean(type, () -> bean, bd -> bd.setPrimary(true));
    }
    ctx.registerBean(BeanProvider.class, () -> new ContextBeanProvider(ctx));
    // The adapters normally contribute these platform beans.
    ctx.registerBean(
        com.fasterxml.jackson.databind.ObjectMapper.class,
        () -> new com.fasterxml.jackson.databind.ObjectMapper().findAndRegisterModules());
    int i = 0;
    for (Class<?> uiClass : uiClasses) {
      var name = "routedClassProvider_" + (i++) + "_" + uiClass.getSimpleName();
      if (compiled && uiClass.isAnnotationPresent(io.mateu.uidl.annotations.UI.class)) {
        ctx.registerBean(
            name, io.mateu.uidl.interfaces.RouteResolver.class, () -> compiledRoutesOf(uiClass));
      } else {
        ctx.registerBean(name, RoutedClassProvider.class, () -> () -> uiClass);
      }
    }
    registerCore(ctx);
    ctx.refresh();
    // Framework internals resolve beans through this static holder (MateuBeanProvider.get()).
    MateuBeanProvider.setBeanProvider(ctx.getBean(BeanProvider.class));
    return new TestMateu(ctx);
  }

  /**
   * Boot a backend whose routes are served the way the WebFlux, Quarkus and Helidon annotation
   * processors serve them: one pre-compiled {@link io.mateu.uidl.interfaces.RouteResolver} per
   * mount, matching the mount's ABSOLUTE path with no parent route, and NO {@link
   * RoutedClassProvider} — the MVC/Micronaut shape is {@link #withUis}.
   */
  public static TestMateu withCompiledRouteResolvers(Class<?>... uiClasses) {
    var ctx = new AnnotationConfigApplicationContext();
    ctx.registerBean(BeanProvider.class, () -> new ContextBeanProvider(ctx));
    ctx.registerBean(
        com.fasterxml.jackson.databind.ObjectMapper.class,
        () -> new com.fasterxml.jackson.databind.ObjectMapper().findAndRegisterModules());
    int i = 0;
    for (Class<?> uiClass : uiClasses) {
      var name = "routeResolver_" + (i++) + "_" + uiClass.getSimpleName();
      ctx.registerBean(
          name, io.mateu.uidl.interfaces.RouteResolver.class, () -> compiledRoutesOf(uiClass));
    }
    registerCore(ctx);
    ctx.refresh();
    MateuBeanProvider.setBeanProvider(ctx.getBean(BeanProvider.class));
    return new TestMateu(ctx);
  }

  private String selfBaseUrl = FakeHttpRequest.SELF_BASE_URL;

  /**
   * Requests from now on carry no view of the local socket, like the other backends' conformance
   * runners: a relative proxied url then fails before any call is made — the answer no longer
   * depends on whether something listens on this machine's port 8080.
   */
  public TestMateu withoutSelfBaseUrl() {
    this.selfBaseUrl = null;
    return this;
  }

  /** What a renderer that loads parts after the page says of itself. */
  public static final String LOADS_LATER = "test/1 loads/1";

  private String renderer;

  /** Requests from now on come from {@code renderer} (null: from one that does not say). */
  public TestMateu renderer(String renderer) {
    this.renderer = renderer;
    return this;
  }

  private FakeHttpRequest request(RunActionRqDto rq) {
    var httpRequest = new FakeHttpRequest(rq).withSelfBaseUrl(selfBaseUrl);
    return renderer == null ? httpRequest : httpRequest.withHeader("X-Mateu-Renderer", renderer);
  }

  /** Initial page load for a route — what the browser does when navigating to it. */
  public UIIncrementDto sync(String route) {
    return run(RunActionRqDto.builder().route(route).actionId("").build());
  }

  /** The same, sent to the controller of a mount ({@code baseUrl}, e.g. {@code /books}). */
  public UIIncrementDto runAt(String baseUrl, RunActionRqDto rq) {
    try {
      var httpRequest = request(rq).withAttribute("baseUrl", baseUrl);
      var result = service.runAction("", rq, baseUrl, httpRequest).blockFirst();
      if (result == null) {
        throw new AssertionError("runAction produced no increment for " + rq);
      }
      return io.mateu.core.infra.security.DrawnAndAccepted.look(result, httpRequest);
    } catch (RuntimeException | Error e) {
      throw e;
    } catch (Throwable t) {
      throw new AssertionError("runAction failed for " + rq, t);
    }
  }

  /** Full-control variant: run any action with component state, serverSideType, etc. */
  private static final String SSE_PATH = "/mateu/v3/sse/x";

  public UIIncrementDto run(RunActionRqDto rq) {
    try {
      // Adapters set the "baseUrl" request attribute; internal wraps (e.g. the crud mediator)
      // read it and NPE without it.
      var httpRequest = request(rq).withAttribute("baseUrl", "");
      Flux<UIIncrementDto> flux = service.runAction("", rq, "", httpRequest);
      var result = flux.blockFirst();
      if (result == null) {
        throw new AssertionError("runAction produced no increment for " + rq);
      }
      return io.mateu.core.infra.security.DrawnAndAccepted.look(result, httpRequest);
    } catch (RuntimeException | Error e) {
      throw e;
    } catch (Throwable t) {
      throw new AssertionError("runAction failed for " + rq, t);
    }
  }

  /** Same as {@link #run(RunActionRqDto)}, with the given query string's parameters. */
  public UIIncrementDto runWithQuery(RunActionRqDto rq, java.util.Map<String, String> query) {
    try {
      var httpRequest = request(rq).withParameters(query).withAttribute("baseUrl", "");
      return io.mateu.core.infra.security.DrawnAndAccepted.look(
          service.runAction("", rq, "", httpRequest).blockFirst(), httpRequest);
    } catch (RuntimeException | Error e) {
      throw e;
    } catch (Throwable t) {
      throw new AssertionError("runAction failed for " + rq, t);
    }
  }

  /** Same as {@link #run(RunActionRqDto)}, sending the given request headers (e.g. a token). */
  public UIIncrementDto run(RunActionRqDto rq, java.util.Map<String, String> headers) {
    return run(rq, headers, java.util.Map.of());
  }

  /** As {@link #run(RunActionRqDto, java.util.Map)}, with what the query string says. */
  public UIIncrementDto run(
      RunActionRqDto rq,
      java.util.Map<String, String> headers,
      java.util.Map<String, String> query) {
    try {
      var httpRequest = request(rq).withParameters(query).withAttribute("baseUrl", "");
      headers.forEach(httpRequest::withHeader);
      Flux<UIIncrementDto> flux = service.runAction("", rq, "", httpRequest);
      var result = flux.blockFirst();
      if (result == null) {
        throw new AssertionError("runAction produced no increment for " + rq);
      }
      return io.mateu.core.infra.security.DrawnAndAccepted.look(result, httpRequest);
    } catch (RuntimeException | Error e) {
      throw e;
    } catch (Throwable t) {
      throw new AssertionError("runAction failed for " + rq, t);
    }
  }

  /** The increments as they come — for an open-ended stream (e.g. the live-updates events). */
  public Flux<UIIncrementDto> stream(RunActionRqDto rq) {
    try {
      var httpRequest = request(rq).withAttribute("baseUrl", "").withPath(SSE_PATH);
      return service.runAction("", rq, "", httpRequest);
    } catch (RuntimeException | Error e) {
      throw e;
    } catch (Throwable t) {
      throw new AssertionError("runAction failed for " + rq, t);
    }
  }

  /** Same as {@link #stream(RunActionRqDto)}, sending the given request headers. */
  public Flux<UIIncrementDto> stream(RunActionRqDto rq, java.util.Map<String, String> headers) {
    try {
      var httpRequest = request(rq).withAttribute("baseUrl", "").withPath(SSE_PATH);
      headers.forEach(httpRequest::withHeader);
      return service.runAction("", rq, "", httpRequest);
    } catch (RuntimeException | Error e) {
      throw e;
    } catch (Throwable t) {
      throw new AssertionError("runAction failed for " + rq, t);
    }
  }

  /** All increments (some flows emit several, e.g. remote menus). */
  public List<UIIncrementDto> runAll(RunActionRqDto rq) {
    try {
      var httpRequest = request(rq).withAttribute("baseUrl", "");
      return service.runAction("", rq, "", httpRequest).collectList().block();
    } catch (RuntimeException | Error e) {
      throw e;
    } catch (Throwable t) {
      throw new AssertionError("runAction failed for " + rq, t);
    }
  }

  public ApplicationContext context() {
    return ctx;
  }

  @Override
  public void close() {
    if (ctx != null) {
      ctx.close();
    }
    ctx = null;
    service = null;
  }

  /**
   * Every container lookup the core made through the test's bean provider since the last {@link
   * #resetLookups()}, as {@code "getBean <type name>"} / {@code "getBeans <type name>"} → count.
   * This is what an adapter's provider would answer by asking Spring's {@code getBeansOfType} or
   * CDI's {@code BeanManager}, so it is the number the request budget gates.
   */
  public java.util.Map<String, Integer> lookups() {
    return provider().lookups();
  }

  /** Forget the lookups counted so far (typically after a warm-up request). */
  public void resetLookups() {
    provider().lookups.clear();
  }

  private ContextBeanProvider provider() {
    return (ContextBeanProvider) ctx.getBean(BeanProvider.class);
  }

  private static final class ContextBeanProvider implements BeanProvider {
    private final ApplicationContext ctx;
    private final java.util.concurrent.ConcurrentHashMap<
            String, java.util.concurrent.atomic.LongAdder>
        lookups = new java.util.concurrent.ConcurrentHashMap<>();

    ContextBeanProvider(ApplicationContext ctx) {
      this.ctx = ctx;
    }

    private void count(String kind, Class<?> clazz) {
      lookups
          .computeIfAbsent(
              kind + " " + clazz.getName(), k -> new java.util.concurrent.atomic.LongAdder())
          .increment();
    }

    java.util.Map<String, Integer> lookups() {
      var out = new java.util.TreeMap<String, Integer>();
      lookups.forEach((k, v) -> out.put(k, v.intValue()));
      return out;
    }

    @Override
    public <T> T getBean(Class<T> clazz) {
      count("getBean", clazz);
      try {
        return ctx.getBean(clazz);
      } catch (Exception e) {
        return null;
      }
    }

    @Override
    public <T> Collection<T> getBeans(Class<T> clazz) {
      count("getBeans", clazz);
      try {
        return ctx.getBeansOfType(clazz).values();
      } catch (Exception e) {
        return List.of();
      }
    }
  }
}
