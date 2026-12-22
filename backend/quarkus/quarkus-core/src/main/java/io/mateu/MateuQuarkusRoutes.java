package io.mateu;

import io.mateu.core.application.MateuService;
import io.mateu.core.application.mcp.McpEndpoint;
import io.mateu.core.application.runaction.RouteRegistry;
import io.mateu.core.application.runaction.YamlAppLoader;
import io.mateu.core.infra.AssetCompression;
import io.mateu.core.infra.ClasspathAssets;
import io.mateu.core.infra.ClientErrorLog;
import io.mateu.core.infra.ClientMetrics;
import io.mateu.core.infra.CorsPolicy;
import io.mateu.core.infra.MateuController;
import io.mateu.core.infra.StaticAssetCaching;
import io.mateu.core.infra.WireMapper;
import io.mateu.core.infra.YamlMounts;
import io.mateu.core.infra.documents.DocumentDownloads;
import io.mateu.dtos.RunActionRqDto;
import io.vertx.core.http.HttpMethod;
import io.vertx.ext.web.Router;
import io.vertx.ext.web.RoutingContext;
import io.vertx.ext.web.handler.BodyHandler;
import jakarta.enterprise.context.ApplicationScoped;
import jakarta.enterprise.event.Observes;
import jakarta.enterprise.inject.Any;
import jakarta.enterprise.inject.spi.BeanManager;
import jakarta.inject.Inject;
import java.util.List;
import java.util.Optional;
import org.eclipse.microprofile.config.inject.ConfigProperty;

/**
 * The adapter-level HTTP surface on Quarkus, registered on the Vert.x router (ahead of Quarkus
 * REST): the {@code mateu.cors.allowed-origins} allow-list ({@link CorsPolicy}), the asset cache
 * policy ({@link StaticAssetCaching}), the renderer's error reports ({@link ClientErrorLog}), the
 * MCP endpoint ({@link McpEndpoint}, only with {@code mateu.mcp.enabled=true}), the renderer's
 * assets from the classpath {@code static/} folder the renderer jars ship them in ({@link
 * ClasspathAssets} — Quarkus' own static handler serves only {@code META-INF/resources}) and, for a
 * deployment with no Java {@code @UI}, the YAML mounts ({@link YamlMounts}). The same contract as
 * every other adapter, each piece decided in core.
 */
@ApplicationScoped
public class MateuQuarkusRoutes {

  // Ahead of Quarkus REST (and of the static resources handler).
  private static final int EARLY = Integer.MIN_VALUE + 100;

  /**
   * After Quarkus' HTTP security (its filters run at route order {@code -priority}: authentication
   * -200, authorization -100) and still ahead of Quarkus REST. A YAML mount serves the app's
   * screens, so it must see who is calling: at {@link #EARLY} it ran before authentication — {@code
   * access:} refused every caller, an admin included — and before authorization, so the app's own
   * {@code quarkus.http.auth.permission} policies never applied to it.
   */
  static final int AFTER_SECURITY = -50;

  @Inject MateuService service;
  @Inject RouteRegistry routeRegistry;
  @Inject YamlAppLoader yamlAppLoader;
  @Inject BeanManager beanManager;

  @ConfigProperty(name = CorsPolicy.ALLOWED_ORIGINS_PROPERTY)
  Optional<String> allowedOrigins;

  @ConfigProperty(name = CorsPolicy.ALLOW_CREDENTIALS_PROPERTY, defaultValue = "false")
  String allowCredentials;

  @ConfigProperty(name = CorsPolicy.PATHS_PROPERTY)
  Optional<String> corsPaths;

  @ConfigProperty(name = McpEndpoint.ENABLED_PROPERTY, defaultValue = "false")
  boolean mcpEnabled;

  @ConfigProperty(
      name = io.mateu.core.infra.dev.DevEndpoint.ENABLED_PROPERTY,
      defaultValue = "false")
  boolean devEnabled;

  @ConfigProperty(name = io.mateu.core.infra.dev.DevEndpoint.SPECS_DIR_PROPERTY)
  Optional<String> devSpecsDir;

  @ConfigProperty(name = ClientErrorLog.ENABLED_PROPERTY, defaultValue = "true")
  boolean clientLogEnabled;

  @ConfigProperty(name = StaticAssetCaching.ENABLED_PROPERTY, defaultValue = "true")
  boolean assetCachingEnabled;

  void register(@Observes Router router) {
    versionHeaders(router);
    securityHeaders(router);
    cors(router);
    jsonBodies(router);
    if (assetCachingEnabled) {
      assetCaching(router);
    }
    rendererAssets(router);
    clientLog(router);
    clientMetrics(router);
    documents(router);
    if (mcpEnabled) {
      mcp(router);
    }
    if (devEnabled) {
      dev(router);
    }
    yamlMounts(router);
  }

  /**
   * The version headers of Mateu's endpoints: every response carries the build id ({@link
   * io.mateu.core.infra.versioning.AppBuild#HEADER}) — refusals and errors included — and the
   * renderer a request names is checked against this server's wire major. The id is set when the
   * headers are written: the first request is the one that builds the wire type allow-list.
   */
  private void versionHeaders(Router router) {
    router
        .route()
        .order(EARLY)
        .handler(
            rc -> {
              var request = rc.request();
              if (CorsPolicy.appliesTo(request.path())) {
                io.mateu.core.infra.versioning.RendererCompatibility.check(
                    request.getHeader(io.mateu.core.infra.versioning.RendererCompatibility.HEADER));
                boolean stream = io.mateu.core.infra.SseHeaders.isStream(request.path());
                rc.addHeadersEndHandler(
                    v -> {
                      var build = io.mateu.core.infra.versioning.AppBuild.id();
                      if (build != null) {
                        rc.response()
                            .putHeader(io.mateu.core.infra.versioning.AppBuild.HEADER, build);
                      }
                      // Real User Monitoring on? (ClientMetrics: no header = off)
                      var rum = io.mateu.core.infra.ClientMetrics.header();
                      if (rum != null) {
                        rc.response().putHeader(io.mateu.core.infra.ClientMetrics.HEADER, rum);
                      }
                      if (stream) {
                        // an event stream a buffering proxy passes on as it is written
                        io.mateu.core.infra.SseHeaders.HEADERS.forEach(rc.response()::putHeader);
                      }
                    });
              }
              rc.next();
            });
  }

  /**
   * The browser security headers ({@link io.mateu.core.infra.SecurityHeaders}, {@code
   * mateu.security-headers.*}) on every response, where the application has not set the header.
   */
  private void securityHeaders(Router router) {
    var config = org.eclipse.microprofile.config.ConfigProvider.getConfig();
    var headers =
        io.mateu.core.infra.SecurityHeaders.of(
                name -> config.getOptionalValue(name, String.class).orElse(null))
            .headers();
    if (headers.isEmpty()) {
      return;
    }
    router
        .route()
        .order(EARLY)
        .handler(
            rc -> {
              rc.addHeadersEndHandler(
                  v ->
                      headers.forEach(
                          (name, value) -> {
                            if (!rc.response().headers().contains(name)) {
                              rc.response().putHeader(name, value);
                            }
                          }));
              rc.next();
            });
  }

  private void cors(Router router) {
    var policy =
        CorsPolicy.of(allowedOrigins.orElse(null), allowCredentials, corsPaths.orElse(null));
    if (!policy.enabled()) {
      return;
    }
    router
        .route()
        .order(EARLY)
        .handler(
            rc -> {
              var request = rc.request();
              String origin = request.getHeader("Origin");
              if (origin == null || !policy.covers(request.path())) {
                rc.next();
                return;
              }
              String requestMethod = request.getHeader("Access-Control-Request-Method");
              if (CorsPolicy.isPreflight(request.method().name(), origin, requestMethod)) {
                var headers =
                    policy.preflightHeaders(
                        origin, requestMethod, request.getHeader("Access-Control-Request-Headers"));
                if (headers == null) {
                  rc.response().setStatusCode(403).end();
                  return;
                }
                headers.forEach(rc.response()::putHeader);
                rc.response().setStatusCode(200).end();
                return;
              }
              policy.responseHeaders(origin).forEach(rc.response()::putHeader);
              rc.next();
            });
  }

  /**
   * 415 to a POST to Mateu's action endpoints whose body is not declared JSON ({@link
   * io.mateu.core.infra.security.JsonBodyGuard}): the CORS-simple requests a cross-site page could
   * forge with the user's cookies. Ahead of Quarkus REST, which bound a text/plain body anyway.
   */
  private void jsonBodies(Router router) {
    router
        .route()
        .order(EARLY)
        .handler(
            rc -> {
              var request = rc.request();
              String contentType = request.getHeader("Content-Type");
              if (io.mateu.core.infra.security.JsonBodyGuard.refuses(
                  request.method().name(), request.path(), contentType)) {
                rc.response()
                    .setStatusCode(
                        io.mateu.core.infra.security.JsonBodyGuard.UNSUPPORTED_MEDIA_TYPE)
                    .putHeader("Content-Type", "text/plain;charset=UTF-8")
                    .end(io.mateu.core.infra.security.JsonBodyGuard.MESSAGE);
                return;
              }
              // Quarkus REST refuses a media type with blanks around its parameters
              // ("application/json ;charset=UTF-8"), which every other adapter reads as JSON
              var normalized = io.mateu.core.infra.security.JsonBodyGuard.normalized(contentType);
              if (normalized != null
                  && !normalized.equals(contentType)
                  && io.mateu.core.infra.security.JsonBodyGuard.guards(request.path())) {
                request.headers().set("Content-Type", normalized);
              }
              rc.next();
            });
  }

  private void assetCaching(Router router) {
    router
        .route()
        .order(EARLY + 1)
        .handler(
            rc -> {
              String policy = StaticAssetCaching.cacheControlFor(rc.request().path());
              if (policy != null) {
                rc.addHeadersEndHandler(
                    v -> {
                      int status = rc.response().getStatusCode();
                      if (status == 200 || status == 304) {
                        rc.response().putHeader("Cache-Control", policy);
                      }
                    });
              }
              rc.next();
            });
  }

  /**
   * {@code /assets/**}, {@code /js/**}, {@code /myassets/**}, {@code /_redwood/**} and {@code
   * /version_<n>/**} from the classpath {@code static/} folder. After Quarkus' HTTP security (like
   * its own static handler, so the app's permission policies cover them) and ahead of Quarkus REST;
   * a path with nothing behind it passes on, so an app's own endpoint or resource still answers it.
   */
  static void rendererAssets(Router router) {
    router
        .getWithRegex("/(assets|js|myassets|_redwood|version_[^/]+)/.+")
        .order(AFTER_SECURITY)
        .blockingHandler(MateuQuarkusRoutes::serveAsset, false);
    router
        .headWithRegex("/(assets|js|myassets|_redwood|version_[^/]+)/.+")
        .order(AFTER_SECURITY)
        .blockingHandler(MateuQuarkusRoutes::serveAsset, false);
  }

  private static void serveAsset(RoutingContext rc) {
    var asset =
        ClasspathAssets.find(Thread.currentThread().getContextClassLoader(), rc.normalizedPath());
    if (asset == null) {
      rc.next();
      return;
    }
    var request = rc.request();
    var response = rc.response();
    boolean gzip =
        AssetCompression.shouldGzip(
            AssetCompression.enabled(),
            asset.path(),
            asset.contentLength(),
            request.getHeader("Accept-Encoding"));
    if (AssetCompression.compressible(asset.path())) {
      response.putHeader("Vary", "Accept-Encoding");
    }
    String etag = gzip ? AssetCompression.gzipEtag(asset.etag()) : asset.etag();
    if (etag != null) {
      response.putHeader("ETag", etag);
    }
    String lastModified = asset.lastModifiedHeader();
    if (lastModified != null) {
      response.putHeader("Last-Modified", lastModified);
    }
    if (asset.notModified(
        request.getHeader("If-None-Match"), request.getHeader("If-Modified-Since"), etag)) {
      response.setStatusCode(304).end();
      return;
    }
    String contentType = asset.contentType();
    if (contentType != null) {
      response.putHeader("Content-Type", contentType);
    }
    try {
      byte[] body =
          gzip
              ? AssetCompression.gzipped(
                  asset.url().toString(), asset.contentLength(), asset.lastModified(), asset::read)
              : asset.read();
      if (gzip) {
        // already compressed: Vert.x's own compression (quarkus.http.enable-compression) leaves
        // a response that names its encoding alone
        response.putHeader("Content-Encoding", "gzip");
      }
      if (request.method() == HttpMethod.HEAD) {
        response.putHeader("Content-Length", String.valueOf(body.length)).end();
      } else {
        response.end(io.vertx.core.buffer.Buffer.buffer(body));
      }
    } catch (java.io.IOException e) {
      rc.fail(e);
    }
  }

  private void clientLog(Router router) {
    router
        .routeWithRegex(
            HttpMethod.POST, ".*" + java.util.regex.Pattern.quote(ClientErrorLog.PATH_SUFFIX))
        .order(EARLY + 2)
        .handler(BodyHandler.create().setBodyLimit(ClientErrorLog.MAX_BODY_BYTES + 1))
        .blockingHandler(
            rc -> {
              if (!clientLogEnabled) {
                rc.response().setStatusCode(ClientErrorLog.NOT_FOUND).end();
                return;
              }
              var body = rc.body().buffer();
              var user = rc.user() != null ? rc.user().subject() : null;
              // rate-limited per user, else per client address (the endpoint is open)
              var client =
                  java.util.Optional.ofNullable(rc.request().remoteAddress())
                      .map(io.vertx.core.net.SocketAddress::host)
                      .orElse(null);
              rc.response()
                  .setStatusCode(
                      ClientErrorLog.handle(body == null ? null : body.getBytes(), user, client))
                  .end();
            });
  }

  // POST <baseUrl>/mateu/v3/client-metrics: Real User Monitoring (ClientMetrics; 404 when off)
  private void clientMetrics(Router router) {
    router
        .routeWithRegex(
            HttpMethod.POST, ".*" + java.util.regex.Pattern.quote(ClientMetrics.PATH_SUFFIX))
        .order(EARLY + 2)
        .handler(BodyHandler.create().setBodyLimit(ClientMetrics.MAX_BODY_BYTES + 1))
        .blockingHandler(
            rc -> {
              var body = rc.body().buffer();
              var user = rc.user() != null ? rc.user().subject() : null;
              var client =
                  java.util.Optional.ofNullable(rc.request().remoteAddress())
                      .map(io.vertx.core.net.SocketAddress::host)
                      .orElse(null);
              rc.response()
                  .setStatusCode(
                      ClientMetrics.handle(body == null ? null : body.getBytes(), user, client))
                  .end();
            });
  }

  // GET <baseUrl>/mateu/v3/documents/<token>: a document an action produced, served once
  // (DocumentDownloads). Early, before any auth: the single-use token is the authorization.
  private void documents(Router router) {
    router
        .routeWithRegex(
            HttpMethod.GET,
            ".*" + java.util.regex.Pattern.quote(DocumentDownloads.PATH_MARKER) + "[A-Za-z0-9_-]+")
        .order(EARLY + 2)
        .blockingHandler(
            rc -> {
              var served = DocumentDownloads.serve(rc.request().path());
              var response = rc.response().setStatusCode(served.status());
              served.headers().forEach(response::putHeader);
              response.end(io.vertx.core.buffer.Buffer.buffer(served.body()));
            });
  }

  private void mcp(Router router) {
    var endpoint = new McpEndpoint(service);
    router
        .post(McpEndpoint.PATH)
        // after Quarkus' HTTP security, like the YAML mounts: at EARLY the app's
        // quarkus.http.auth.permission policies never applied to MCP, and its tools ran anonymous
        .order(AFTER_SECURITY)
        .handler(BodyHandler.create())
        .blockingHandler(
            rc -> {
              try {
                String response =
                    endpoint.handle(
                        rc.body().asString(),
                        rq ->
                            new QuarkusHttpRequest(rc.request())
                                .withIdentityOf(rc)
                                .storeRunActionRqDto(rq));
                if (response == null) {
                  rc.response().setStatusCode(McpEndpoint.ACCEPTED).end();
                } else {
                  rc.response().putHeader("Content-Type", "application/json").end(response);
                }
              } catch (Exception e) {
                rc.fail(e);
              }
            });
  }

  /** Live reload ({@code mateu.dev=true} only): the dev event stream and the reload trigger. */
  private void dev(Router router) {
    io.mateu.core.infra.dev.DevEndpoint.enable(devSpecsDir.orElse(null));
    router
        .get(io.mateu.core.infra.dev.DevEndpoint.EVENTS_PATH)
        .order(EARLY + 3)
        .handler(
            rc -> {
              var response = rc.response();
              response
                  .setChunked(true)
                  .putHeader("Content-Type", "text/event-stream")
                  .putHeader("Cache-Control", io.mateu.core.infra.SseHeaders.NO_CACHE_NO_TRANSFORM)
                  .putHeader(
                      io.mateu.core.infra.SseHeaders.X_ACCEL_BUFFERING,
                      io.mateu.core.infra.SseHeaders.NO_BUFFERING);
              var context = rc.vertx().getOrCreateContext();
              var subscription =
                  io.mateu.core.infra.dev.DevEndpoint.events()
                      .subscribe(
                          json ->
                              context.runOnContext(
                                  v -> {
                                    if (!response.closed()) {
                                      response.write(io.mateu.core.infra.dev.DevEndpoint.sse(json));
                                    }
                                  }),
                          error -> {},
                          // shutting down: end it, or the graceful shutdown waits on the stream
                          () ->
                              context.runOnContext(
                                  v -> {
                                    if (!response.closed() && !response.ended()) {
                                      response.end();
                                    }
                                  }));
              response.closeHandler(v -> subscription.dispose());
            });
    router
        .post(io.mateu.core.infra.dev.DevEndpoint.RELOAD_PATH)
        .order(EARLY + 3)
        .handler(
            rc ->
                rc.response()
                    .setStatusCode(
                        io.mateu.core.infra.dev.DevEndpoint.reload(rc.request().getParam("scope")))
                    .end());
  }

  private void yamlMounts(Router router) {
    if (!YamlMounts.present(Thread.currentThread().getContextClassLoader())) {
      return;
    }
    // served next to the @UI classes: a base path a class already serves is left to it
    yamlMountRoutes(
        router,
        YamlMounts.notServedByClasses(
            YamlMounts.mounts(routeRegistry, yamlAppLoader), classBaseUrls(beanManager)),
        service,
        routeRegistry,
        yamlAppLoader);
  }

  /** The base URLs of the generated controllers (the {@code @UI}s of the deployment). */
  private static java.util.List<String> classBaseUrls(
      jakarta.enterprise.inject.spi.BeanManager beanManager) {
    var baseUrls = new java.util.ArrayList<String>();
    for (var bean : beanManager.getBeans(MateuController.class, Any.Literal.INSTANCE)) {
      try {
        baseUrls.add(
            ((MateuController)
                    beanManager.getReference(
                        bean, MateuController.class, beanManager.createCreationalContext(bean)))
                .getBaseUrl());
      } catch (RuntimeException e) {
        // a controller that cannot be resolved here serves no YAML mount path either
      }
    }
    return baseUrls;
  }

  /**
   * The routes of the given YAML mounts: the SPA shell, the mobile manifest, the sync/SSE API and
   * the deep links. Split from the presence check so it can be exercised on a plain Vert.x router.
   */
  static void yamlMountRoutes(
      Router router,
      List<YamlMounts.Mount> mounts,
      MateuService service,
      RouteRegistry routeRegistry,
      YamlAppLoader yamlAppLoader) {
    for (var mount : mounts) {
      router.get(mount.spaPath()).order(AFTER_SECURITY).blockingHandler(rc -> index(rc, mount));
      router
          .get(mount.apiPrefix() + "/v3/manifest")
          .order(AFTER_SECURITY)
          .blockingHandler(
              rc -> {
                var response = rc.response();
                io.mateu.core.infra.MobileManifest.HEADERS.forEach(response::putHeader);
                response.end(
                    YamlMounts.manifestJson(routeRegistry, yamlAppLoader, mount.basePath()));
              });
      router
          .get(mount.apiPrefix() + "/v3/pwa/:file")
          .order(AFTER_SECURITY)
          .blockingHandler(
              rc -> {
                var asset =
                    YamlMounts.pwaAsset(
                        routeRegistry,
                        yamlAppLoader,
                        mount.basePath(),
                        rc.pathParam("file"),
                        publicBase(rc));
                if (asset == null) {
                  rc.response().setStatusCode(404).end();
                  return;
                }
                var response = rc.response();
                asset.headers().forEach(response::putHeader);
                response.end(io.vertx.core.buffer.Buffer.buffer(asset.body()));
              });
      router
          .postWithRegex(
              java.util.regex.Pattern.quote(mount.apiPrefix() + "/v3/") + "(sync|sse)/.*")
          .order(AFTER_SECURITY + 1)
          .handler(BodyHandler.create())
          .blockingHandler(rc -> run(rc, mount, service));
      // Deep links answer the mount's index: AFTER Quarkus REST and the static resources, which
      // pass on what they do not serve, so the app's own endpoints and the assets keep winning.
      String deepLinks =
          mount.basePath().isEmpty()
              ? "/(" + io.mateu.core.infra.SpaFallback.NOT_AN_ASSET + ")?"
              : java.util.regex.Pattern.quote(mount.spaPath() + "/")
                  + "("
                  + io.mateu.core.infra.SpaFallback.NOT_AN_ASSET
                  + ")?";
      router
          .getWithRegex(deepLinks)
          .order(Integer.MAX_VALUE - 100)
          .blockingHandler(
              rc -> {
                if (rc.request().path().contains("/mateu/")
                    // a navigation, not a data fetch (see SpaFallback.acceptsHtml)
                    || !io.mateu.core.infra.SpaFallback.acceptsHtml(
                        rc.request().getHeader("Accept"))) {
                  rc.next();
                } else {
                  index(rc, mount);
                }
              });
    }
  }

  private static void index(RoutingContext rc, YamlMounts.Mount mount) {
    rc.response()
        .putHeader("Content-Type", "text/html;charset=UTF-8")
        .end(mount.indexHtml(publicBase(rc)));
  }

  /**
   * The public base of a request ({@link io.mateu.core.infra.PublicBase}): {@code
   * quarkus.http.root-path}, a proxy's prefix.
   */
  private static String publicBase(RoutingContext rc) {
    return io.mateu.core.infra.PublicBase.of(
        io.mateu.core.infra.PublicBase.configuredContextPath(),
        rc.request().getHeader(io.mateu.core.infra.PublicBase.FORWARDED_PREFIX_HEADER));
  }

  private static void run(RoutingContext rc, YamlMounts.Mount mount, MateuService service) {
    try {
      var rq = WireMapper.shared().readValue(rc.body().asString(), RunActionRqDto.class);
      var httpRequest =
          new QuarkusHttpRequest(rc.request()).withIdentityOf(rc).storeRunActionRqDto(rq);
      httpRequest.setAttribute("uiId", "");
      httpRequest.setAttribute("baseUrl", mount.basePath());
      var increments =
          service.runAction(
              mount.basePath(),
              YamlMounts.mountRequest(mount.basePath(), rq),
              mount.basePath(),
              httpRequest);
      var response = rc.response();
      if (rc.request().path().startsWith(mount.apiPrefix() + "/v3/sse/")) {
        // the stream's head goes out with its first event: the request is guarded lazily, and a
        // refusal arriving before it is still answered as a 403 (once committed, it cannot be)
        Runnable head =
            () -> {
              if (!response.headWritten()) {
                response.setChunked(true).putHeader("Content-Type", "text/event-stream");
                io.mateu.core.infra.SseHeaders.HEADERS.forEach(response::putHeader);
              }
            };
        increments.subscribe(
            increment -> {
              head.run();
              response.write(WireMapper.sseEvent(increment));
            },
            error -> {
              if (forbiddenIn(error) != null && !response.headWritten()) {
                forbid(response);
              } else {
                rc.fail(error);
              }
            },
            () -> {
              head.run();
              response.end();
            });
      } else {
        var increment = increments.blockFirst();
        response
            .putHeader("Content-Type", "application/json")
            .end(WireMapper.shared().writeValueAsString(increment));
      }
    } catch (Throwable t) {
      var forbidden = forbiddenIn(t);
      if (forbidden != null) {
        forbid(rc.response());
      } else {
        rc.fail(t);
      }
    }
  }

  /** What the JAX-RS MateuForbiddenExceptionMapper answers: a refusal is a 403, not a 500. */
  private static void forbid(io.vertx.core.http.HttpServerResponse response) {
    response
        .setStatusCode(403)
        .putHeader("Content-Type", "text/plain")
        .end(io.mateu.core.application.security.MateuForbiddenException.publicMessage());
  }

  private static io.mateu.core.application.security.MateuForbiddenException forbiddenIn(
      Throwable t) {
    for (var cause = t; cause != null; cause = cause.getCause()) {
      if (cause instanceof io.mateu.core.application.security.MateuForbiddenException forbidden) {
        return forbidden;
      }
    }
    return null;
  }
}
