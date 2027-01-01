package io.mateu.integrationtests;

import static io.restassured.RestAssured.given;
import static org.hamcrest.MatcherAssert.assertThat;
import static org.hamcrest.Matchers.containsString;
import static org.hamcrest.Matchers.equalTo;
import static org.hamcrest.Matchers.greaterThan;
import static org.hamcrest.Matchers.greaterThanOrEqualTo;
import static org.hamcrest.Matchers.matchesPattern;
import static org.hamcrest.Matchers.not;
import static org.hamcrest.Matchers.nullValue;
import static org.hamcrest.Matchers.startsWith;

import io.restassured.RestAssured;
import io.restassured.http.ContentType;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpResponse;
import java.util.Iterator;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;

/**
 * The HTTP contract every adapter (MVC, WebFlux, Micronaut, Quarkus, Helidon MP) must honour,
 * written once and run by each adapter's own test suite against its own embedded server. The
 * fixture is a {@code @UI("/hello")} whose every action answers itself.
 */
public class AdapterParityITFoundation {

  // A localhost origin (the VB dev server's): the tests run against a server on localhost, and
  // Micronaut refuses any request from a NON-localhost origin to a localhost server (its
  // drive-by-localhost protection) before the application's filters can allow it.
  public static final String ALLOWED_ORIGIN = "http://localhost:9006";
  public static final String OTHER_ORIGIN = "http://other.example";

  /** The setting that turns {@code GET /mateu/v3/bundle} on (a system property, in these tests). */
  public static final String BUNDLE_ENDPOINT_ENABLED = "mateu.bundle.endpoint.enabled";

  private static final String RQ =
      """
      {
        "route": "/",
        "actionId": "",
        "componentState": {},
        "parameters": {},
        "appState": {}
      }
      """;

  /**
   * {@code v3/sse/**} streams {@code text/event-stream} with one {@code data:} event per increment.
   */
  public void streamsServerSentEvents() {
    given()
        .contentType(ContentType.JSON)
        .accept("text/event-stream")
        .body(RQ)
        .when()
        .post("/hello/mateu/v3/sse/_no_route")
        .then()
        .statusCode(200)
        .header("Content-Type", startsWith("text/event-stream"))
        // a buffering proxy (nginx by default) passes each event on as it is written
        .header("X-Accel-Buffering", equalTo("no"))
        .header("Cache-Control", containsString("no-cache"))
        .header("Cache-Control", containsString("no-transform"))
        .body(startsWith("data:"))
        .body(containsString("\"fragments\""));
  }

  /**
   * A plain {@code @UI("/plain") @Title("Plain form")} class (no handler interfaces) is found
   * through the generated route resolver — a bean the adapter's container must actually register.
   */
  public void resolvesAPlainUiThroughItsGeneratedRouteResolver() {
    given()
        .contentType(ContentType.JSON)
        .body(
            "{\"route\": \"\", \"consumedRoute\": \"_empty\", \"actionId\": \"\","
                + " \"componentState\": {}, \"parameters\": {}, \"appState\": {}}")
        .when()
        .post("/plain/mateu/v3/sync/_no_route")
        .then()
        .statusCode(200)
        .body(containsString("Plain form"));
  }

  /**
   * An UNSIGNED Bearer token claiming {@code roles: [admin]} reveals nothing restricted: with no
   * verifier configured (the test apps configure none) Mateu ignores the token's claims. The
   * fixture is {@code @UI("/restricted")} with a public {@code visibleField} and an
   * {@code @EyesOnly(roles = "admin") adminOnlyField}.
   */
  public void aForgedBearerTokenRevealsNothing() {
    var enc = java.util.Base64.getUrlEncoder().withoutPadding();
    var forged =
        enc.encodeToString("{\"alg\":\"none\"}".getBytes(java.nio.charset.StandardCharsets.UTF_8))
            + "."
            + enc.encodeToString(
                "{\"sub\":\"mallory\",\"roles\":[\"admin\"],\"realm_access\":{\"roles\":[\"admin\"]}}"
                    .getBytes(java.nio.charset.StandardCharsets.UTF_8))
            + ".";
    given()
        .contentType(ContentType.JSON)
        .header("Authorization", "Bearer " + forged)
        .body(
            "{\"route\": \"\", \"consumedRoute\": \"_empty\", \"actionId\": \"\","
                + " \"componentState\": {}, \"parameters\": {}, \"appState\": {}}")
        .when()
        .post("/restricted/mateu/v3/sync/_no_route")
        .then()
        .statusCode(200)
        .body(containsString("visibleField"))
        .body(not(containsString("adminOnlyField")));
  }

  /**
   * The header each adapter's test app turns into an AUTHENTICATED principal carrying the listed
   * roles, the way its framework does it (a Spring Security {@code Authentication}, a WebFlux
   * exchange principal, Micronaut's request principal, a JAX-RS {@code SecurityContext}). The
   * contract below then checks that the principal reaches Mateu's authorization — the positive path
   * {@link #aForgedBearerTokenRevealsNothing} cannot see.
   */
  public static final String PARITY_ROLES_HEADER = "X-Parity-Roles";

  private static String action(String actionId) {
    return "{\"route\": \"\", \"consumedRoute\": \"_empty\", \"actionId\": \""
        + actionId
        + "\", \"componentState\": {}, \"parameters\": {}, \"appState\": {}}";
  }

  /**
   * An {@code @EyesOnly(roles = "admin")} action of {@code @UI("/restricted")} ({@code
   * adminAction}, answering the message {@code "admin action ran"}) is REFUSED with 403 for an
   * anonymous caller — the method never runs — even though nothing on screen offers it.
   */
  public void refusesARestrictedActionToAnAnonymousCaller() {
    given()
        .contentType(ContentType.JSON)
        .body(action("adminAction"))
        .when()
        .post("/restricted/mateu/v3/sync/_no_route")
        .then()
        .statusCode(403)
        .body(not(containsString("admin action ran")));
  }

  /**
   * What {@code @UI("/embeddingowner")} fixes for the list it embeds (its owner) is the page's: a
   * request of the list naming another owner lists the page's, and one without the page's seal is a
   * refused request (403).
   */
  public void bindsAnEmbeddedListToThePageThatDrewIt() {
    var page =
        given()
            .contentType(ContentType.JSON)
            .body(action(""))
            .when()
            .post("/embeddingowner/mateu/v3/sync/_no_route")
            .then()
            .statusCode(200)
            .extract()
            .body()
            .asString();
    var seal = java.util.regex.Pattern.compile("\"_seal\":\"([^\"]+)\"").matcher(page);
    var type =
        java.util.regex.Pattern.compile("\"serverSideType\":\"([^\"]+EmbeddedOrders)\"")
            .matcher(page);
    if (!seal.find() || !type.find()) {
      throw new AssertionError("the page draws no sealed list: " + page);
    }
    given()
        .contentType(ContentType.JSON)
        .body(ordersOfAnotherOwner(type.group(1), "\"_seal\": \"" + seal.group(1) + "\","))
        .when()
        .post("/embeddingowner/mateu/v3/sync/embeddedorders")
        .then()
        .statusCode(200)
        .body(containsString("orders of 7"))
        .body(not(containsString("orders of 8")));
    given()
        .contentType(ContentType.JSON)
        .body(ordersOfAnotherOwner(type.group(1), ""))
        .when()
        .post("/embeddingowner/mateu/v3/sync/embeddedorders")
        .then()
        .statusCode(403)
        .body(not(containsString("orders of")));
  }

  private static String ordersOfAnotherOwner(String type, String seal) {
    return """
        {"route": "/embeddedorders?_embeddedMediator=1", "consumedRoute": "/embeddedorders",
         "serverSideType": "%s", "actionId": "search", "initiatorComponentId": "orders",
         "componentState": {%s "_embeddedMediator": true, "ownerId": "8", "page": 0, "size": 10},
         "appState": {}, "parameters": {}}
        """
        .formatted(type, seal);
  }

  /**
   * An {@code actionId} that names nothing on {@code @UI("/restricted")} — no method, no field, no
   * handler, not advertised — is a refused request (403), never a 200 that re-renders the page as
   * if something had run.
   */
  public void refusesAnActionIdThatNamesNothing() {
    given()
        .contentType(ContentType.JSON)
        .body(action("noSuchThing"))
        .when()
        .post("/restricted/mateu/v3/sync/_no_route")
        .then()
        .statusCode(403)
        .body(not(containsString("visibleField")));
  }

  /**
   * Every response of Mateu's API carries the build id ({@code X-Mateu-Build}) — the same value on
   * an answered action and on a REFUSED one (403), which is how a renderer tells a screen that went
   * stale after a redeployment from a real permission refusal. A request naming a renderer of
   * another wire major ({@code X-Mateu-Renderer}) is still answered.
   */
  public void stampsTheBuildOnEveryMateuResponse() {
    String build =
        given()
            .contentType(ContentType.JSON)
            .header("X-Mateu-Renderer", "vaadin/2.9.0 wire/2.0")
            .body(RQ)
            .when()
            .post("/hello/mateu/v3/sync/_no_route")
            .then()
            .statusCode(200)
            .header("X-Mateu-Build", matchesPattern("[A-Za-z0-9._-]{1,64}"))
            .extract()
            .header("X-Mateu-Build");
    given()
        .contentType(ContentType.JSON)
        .body(action("noSuchThing"))
        .when()
        .post("/restricted/mateu/v3/sync/_no_route")
        .then()
        .statusCode(403)
        .header("X-Mateu-Build", equalTo(build));
  }

  /**
   * A request naming a renderer of another wire major ({@code X-Mateu-Renderer}) reaches {@code
   * io.mateu.core.infra.versioning.RendererCompatibility}, which WARNs the operator once per
   * distinct value — and the request is still answered. Pinned through the checker's memory of the
   * values it warned about (it lives in the server's JVM, which the adapters' tests embed): a fresh
   * value is remembered after one sync call, and a renderer of THIS major is not.
   */
  public void warnsAboutARendererOfAnotherWireMajor() {
    String other = "parity/" + System.nanoTime() + " wire/2.0";
    String same = "parity/" + System.nanoTime() + " wire/3.0";
    for (String renderer : new String[] {other, same}) {
      given()
          .contentType(ContentType.JSON)
          .header("X-Mateu-Renderer", renderer)
          .body(RQ)
          .when()
          .post("/hello/mateu/v3/sync/_no_route")
          .then()
          .statusCode(200);
    }
    java.util.Set<?> warned;
    try {
      var field =
          Class.forName("io.mateu.core.infra.versioning.RendererCompatibility")
              .getDeclaredField("WARNED");
      field.setAccessible(true);
      warned = (java.util.Set<?>) field.get(null);
    } catch (ReflectiveOperationException e) {
      throw new AssertionError("cannot read the renderer checker's memory", e);
    }
    assertThat("a renderer of another wire major is warned about", warned.contains(other));
    assertThat("a renderer of this wire major is not", !warned.contains(same));
  }

  /**
   * The same refusal on the STREAMED leg ({@code /v3/sse/}, the one a LongTask / {@code Action.sse}
   * uses): 403 too. A streamed route produces {@code text/event-stream}, and an adapter whose
   * forbidden handler only answers other media types (or that commits the stream before the request
   * is guarded) answered 500.
   */
  public void refusesARestrictedStreamedActionToAnAnonymousCaller() {
    given()
        .contentType(ContentType.JSON)
        .accept("text/event-stream")
        .body(action("adminAction"))
        .when()
        .post("/restricted/mateu/v3/sse/_no_route")
        .then()
        .statusCode(403)
        .body(not(containsString("admin action ran")));
  }

  /**
   * A caller the framework authenticated with the {@code admin} role (sent as {@code headers}, e.g.
   * {@link #PARITY_ROLES_HEADER}; empty when the test itself establishes the identity) sees the
   * {@code @EyesOnly} field and may run the restricted action: the framework's principal reaches
   * Mateu's authorization on this adapter.
   */
  public void anAuthenticatedPrincipalSeesAndRunsWhatItsRolesAllow(
      java.util.Map<String, String> headers) {
    given()
        .headers(headers)
        .contentType(ContentType.JSON)
        .body(action(""))
        .when()
        .post("/restricted/mateu/v3/sync/_no_route")
        .then()
        .statusCode(200)
        .body(containsString("adminOnlyField"));
    given()
        .headers(headers)
        .contentType(ContentType.JSON)
        .body(action("adminAction"))
        .when()
        .post("/restricted/mateu/v3/sync/_no_route")
        .then()
        .statusCode(200)
        .body(containsString("admin action ran"));
    // the same caller on the STREAMED leg (a LongTask on a role-gated page): the roles reach it
    // there too — on Helidon that leg runs outside Jersey and saw a name-only principal (refused)
    given()
        .headers(headers)
        .contentType(ContentType.JSON)
        .accept("text/event-stream")
        .body(action("adminAction"))
        .when()
        .post("/restricted/mateu/v3/sse/_no_route")
        .then()
        .statusCode(200)
        .body(containsString("admin action ran"));
  }

  /**
   * The error boundary over HTTP. {@code @UI("/failing")} has an action {@code explode} that throws
   * {@code IllegalStateException("db password is hunter2")} and one, {@code refuse}, that throws a
   * {@code UserFacingException("The booking is already checked in")}: the first answers the generic
   * text with a reference id and never its message; the second shows its message as written.
   */
  public void answersAnUnexpectedErrorWithAReferenceNeverItsMessage() {
    given()
        .contentType(ContentType.JSON)
        .body(action("explode"))
        .when()
        .post("/failing/mateu/v3/sync/_no_route")
        .then()
        .statusCode(200)
        .body(containsString("Something went wrong"))
        .body(containsString("Reference: "))
        .body(not(containsString("hunter2")))
        .body(not(containsString("IllegalStateException")));
    given()
        .contentType(ContentType.JSON)
        .body(action("refuse"))
        .when()
        .post("/failing/mateu/v3/sync/_no_route")
        .then()
        .statusCode(200)
        .body(containsString("The booking is already checked in"));
  }

  /**
   * A third-party UI module ({@code @UI("/thirdparty") @Title("Third-party module")} in a package
   * the application does not scan) is served once the application names its package — {@code
   * mateu.ui.modules} or {@code @EnableMateuUiModules} on Spring; the container's own bean
   * discovery elsewhere.
   */
  public void servesANamedThirdPartyUiModule() {
    given()
        .contentType(ContentType.JSON)
        .body(
            "{\"route\": \"\", \"consumedRoute\": \"_empty\", \"actionId\": \"\","
                + " \"componentState\": {}, \"parameters\": {}, \"appState\": {}}")
        .when()
        .post("/thirdparty/mateu/v3/sync/_no_route")
        .then()
        .statusCode(200)
        .body(containsString("Third-party module"));
  }

  /** ...and is NOT served while the application has not named it (no endpoint at all). */
  public void doesNotServeAnUnnamedThirdPartyUiModule() {
    given()
        .contentType(ContentType.JSON)
        .body(RQ)
        .when()
        .post("/thirdparty/mateu/v3/sync/_no_route")
        .then()
        .statusCode(not(equalTo(200)));
  }

  /**
   * What a UI method reads off its {@code HttpRequest} is the HTTP request the adapter received —
   * on the sync AND the streamed leg (a different code path on Helidon). The fixture is
   * {@code @UI("/echo")} with an action {@code echo(HttpRequest)} answering the message {@link
   * #ECHO_EXPECTED} built from: the query parameter {@code q}, the repeated parameter {@code tag},
   * whether {@code q} is among the parameter names, the header {@code X-Echo}, the repeated header
   * {@code X-Multi}, an absent parameter and header (null / empty list — never an exception), and
   * whether {@code path()} ends with the route segment.
   */
  public void passesTheHttpRequestToTheUi() {
    for (String leg : new String[] {"sync", "sse"}) {
      given()
          .contentType(ContentType.JSON)
          .accept("sse".equals(leg) ? "text/event-stream" : "application/json")
          .queryParam("q", "hello")
          .queryParam("tag", "a", "b")
          .header("X-Echo", "hola")
          .header("X-Multi", "one")
          .header("X-Multi", "two")
          // a client claiming another address: by default the adapter reads the SOCKET's, never
          // a header anyone can set (live push and the client-log limits are keyed on it)
          .header("X-Forwarded-For", "203.0.113.9")
          .header("Forwarded", "for=203.0.113.9")
          .header("X-Real-IP", "203.0.113.9")
          .body(action("echo"))
          .when()
          .post("/echo/mateu/v3/" + leg + "/_no_route")
          .then()
          .statusCode(200)
          .body(containsString(ECHO_EXPECTED));
    }
  }

  /**
   * The message {@code @UI("/echo")}'s {@code echo} answers for {@link
   * #passesTheHttpRequestToTheUi}.
   */
  public static final String ECHO_EXPECTED =
      "q=hello;tags=a,b;named=true;header=hola;multi=one,two;"
          + "absentParam=null;absentParams=0;absentHeader=null;absentHeaders=0;path=true;"
          + "remote=local;eventLoop=false";

  /**
   * The text {@code echo(HttpRequest)} answers — kept here so the five adapters' fixtures build it
   * the same way. A repeated value must arrive as one entry per occurrence.
   */
  public static String echo(io.mateu.uidl.interfaces.HttpRequest rq) {
    return "q="
        + rq.getParameterValue("q")
        + ";tags="
        + String.join(",", rq.getParameterValues("tag"))
        + ";named="
        + rq.getParameterNames().contains("q")
        + ";header="
        + rq.getHeaderValue("X-Echo")
        + ";multi="
        + String.join(",", rq.getHeaderValues("X-Multi"))
        + ";absentParam="
        + rq.getParameterValue("absent")
        + ";absentParams="
        + rq.getParameterValues("absent").size()
        + ";absentHeader="
        + rq.getHeaderValue("X-Absent")
        + ";absentHeaders="
        + rq.getHeaderValues("X-Absent").size()
        + ";path="
        + (rq.path() != null && rq.path().endsWith("_no_route"))
        + ";remote="
        + localOr(rq.getRemoteAddress())
        // the action runs off the server's event loop (GA review java-core #6): a synchronous
        // store must never stall the loop that serves every other request
        + ";eventLoop="
        + onEventLoop();
  }

  /** Whether the current thread is a Netty / Reactor Netty / Vert.x event-loop thread. */
  private static boolean onEventLoop() {
    var name = Thread.currentThread().getName().toLowerCase(java.util.Locale.ROOT);
    // reactor-http-nio-* (WebFlux), *EventLoopGroup-* (Netty / Micronaut), vert.x-eventloop-*
    // (Quarkus); Tomcat's http-nio-*-exec-* is a worker, not a loop
    return name.startsWith("reactor-http-")
        || name.contains("eventloop")
        || name.contains("event-loop");
  }

  /** {@code local} for a loopback address (the tests' client), else the address as given. */
  private static String localOr(String address) {
    if (address == null) {
      return "null";
    }
    var a = address.trim();
    if (a.startsWith("/")) {
      a = a.substring(1);
    }
    return a.startsWith("127.")
            || a.equals("::1")
            || a.equals("0:0:0:0:0:0:0:1")
            || a.equals("[::1]")
        ? "local"
        : a;
  }

  /**
   * The phone's push token actions are served on every adapter (their runner is a core bean the
   * adapter must discover): with no sender a registration is answered and not kept, and forgetting
   * a token needs no sign-in.
   */
  public void answersThePushTokenActions() {
    for (var actionId : new String[] {"_push-register", "_push-unregister"}) {
      given()
          .contentType(ContentType.JSON)
          .body(
              """
              {
                "route": "/",
                "actionId": "%s",
                "componentState": {},
                "parameters": {"token": "ExponentPushToken[parity]", "platform": "android",
                               "ui": "https://ops.example.com/hello"},
                "appState": {}
              }
              """
                  .formatted(actionId))
          .when()
          .post("/hello/mateu/v3/sync/_no_route")
          .then()
          .statusCode(200)
          .body(containsString("\"_push\""))
          .body(containsString("\"registered\":false"));
    }
  }

  /** The plain sync endpoint keeps answering one JSON body. */
  public void answersSyncWithJson() {
    given()
        .contentType(ContentType.JSON)
        .body(RQ)
        .when()
        .post("/hello/mateu/v3/sync/_no_route")
        .then()
        .statusCode(200)
        .header("Content-Type", startsWith("application/json"))
        .body(containsString("\"fragments\""));
    acceptsEveryJsonSpelling("/hello/mateu/v3/sync/_no_route", "/hello/mateu/v3/sse/_no_route");
  }

  /**
   * The JSON spellings Mateu's rule accepts, on every adapter: a structured-syntax {@code +json}
   * type (Micronaut answered 415) and blanks around the parameters (Quarkus REST answered 415).
   */
  static final String[] JSON_CONTENT_TYPES = {
    "application/json",
    "application/json; charset=UTF-8",
    "application/json ;charset=UTF-8",
    "application/vnd.mateu+json"
  };

  private static void acceptsEveryJsonSpelling(String... paths) {
    for (String path : paths) {
      for (String contentType : JSON_CONTENT_TYPES) {
        int status;
        try {
          status = postRaw(path, contentType, RQ);
        } catch (Exception e) {
          throw new AssertionError(path + " with Content-Type " + contentType + " failed", e);
        }
        if (status != 200) {
          throw new AssertionError(
              path + " with Content-Type " + contentType + " answered " + status + ", not 200");
        }
      }
    }
  }

  /** The prefix the forwarded-prefix tests send in {@code X-Forwarded-Prefix}. */
  public static final String FORWARDED_PREFIX = "/proxied";

  /**
   * Without {@code mateu.forwarded-prefix.trusted=true} an {@code X-Forwarded-Prefix} is a claim
   * anybody can make: the page is served as it is.
   */
  public void ignoresAnUntrustedForwardedPrefix() {
    given()
        .accept("text/html")
        .header("X-Forwarded-Prefix", FORWARDED_PREFIX)
        .when()
        .get("/hello")
        .then()
        .statusCode(200)
        .body(containsString("<mateu-ui baseUrl=\"/hello\""))
        .body(not(containsString(FORWARDED_PREFIX)));
  }

  /**
   * With {@code mateu.forwarded-prefix.trusted=true}, behind a proxy that strips {@value
   * #FORWARDED_PREFIX} and says so in {@code X-Forwarded-Prefix}: the page names its assets and its
   * API under the prefix, so the browser asks the proxy for them, and the renderer keeps the prefix
   * in the address bar ({@code publicBase}, {@code io.mateu.core.infra.PublicBase}).
   */
  public void servesThePageUnderATrustedForwardedPrefix() {
    for (String path : new String[] {"/hello", "/hello/some/deep/link"}) {
      given()
          .accept("text/html")
          .header("X-Forwarded-Prefix", FORWARDED_PREFIX)
          .when()
          .get(path)
          .then()
          .statusCode(200)
          .body(containsString("<mateu-ui baseUrl=\"" + FORWARDED_PREFIX + "/hello\""))
          .body(containsString("publicBase=\"" + FORWARDED_PREFIX + "\""))
          .body(containsString("\"" + FORWARDED_PREFIX + "/assets/"))
          .body(not(containsString("\"/assets/")));
    }
  }

  /**
   * With {@code mateu.cors.paths} naming {@code coveredAssetPath}: the allow-list also covers that
   * file (the module an {@code Element} of a remote screen imports), and only for the allowed
   * origin.
   */
  public void grantsCrossOriginAccessToTheConfiguredPaths(String coveredAssetPath) {
    given()
        .header("Origin", ALLOWED_ORIGIN)
        .when()
        .get(coveredAssetPath)
        .then()
        .statusCode(200)
        .header("Access-Control-Allow-Origin", equalTo(ALLOWED_ORIGIN));
    given()
        .header("Origin", OTHER_ORIGIN)
        .when()
        .get(coveredAssetPath)
        .then()
        .header("Access-Control-Allow-Origin", nullValue());
  }

  /**
   * The MCP endpoint and the YAML mounts' API see the caller {@code credentials} authenticate (on
   * Helidon MP an app that authenticates only in JAX-RS: they used to run outside it, as nobody):
   * the admin sees the {@code @EyesOnly} field over MCP and reaches the YAML route its {@code
   * access:} restricts, which an anonymous caller does not.
   */
  public void mcpAndYamlMountsSeeTheCallersIdentity(java.util.Map<String, String> credentials) {
    var describe =
        "{\"jsonrpc\":\"2.0\",\"id\":7,\"method\":\"tools/call\",\"params\":{\"name\":"
            + "\"mateu_describe_screen\",\"arguments\":{\"route\":\"restricted\"}}}";
    given()
        .headers(credentials)
        .contentType(ContentType.JSON)
        .body(describe)
        .when()
        .post("/mateu/mcp")
        .then()
        .statusCode(200)
        .body(containsString("adminOnlyField"));
    var restricted =
        "{\"route\": \"/restricted\", \"consumedRoute\": \"\", \"actionId\": \"\","
            + " \"componentState\": {}, \"parameters\": {}, \"appState\": {}}";
    given()
        .contentType(ContentType.JSON)
        .body(restricted)
        .when()
        .post(YAML_MOUNT + "/mateu/v3/sync/_no_route")
        .then()
        .statusCode(403);
    given()
        .headers(credentials)
        .contentType(ContentType.JSON)
        .body(restricted)
        .when()
        .post(YAML_MOUNT + "/mateu/v3/sync/_no_route")
        .then()
        .statusCode(200)
        .body(containsString("YAML parity page"));
    given()
        .headers(credentials)
        .contentType(ContentType.JSON)
        .accept("text/event-stream")
        .body(restricted)
        .when()
        .post(YAML_MOUNT + "/mateu/v3/sse/_no_route")
        .then()
        .statusCode(200)
        .header("Content-Type", startsWith("text/event-stream"))
        .body(containsString("YAML parity page"));
  }

  /**
   * The content types a cross-site page can send WITHOUT a CORS preflight ({@code text/plain}, the
   * two form encodings, or no Content-Type at all), each with a perfectly valid JSON body.
   */
  private static final String[] SIMPLE_REQUEST_CONTENT_TYPES = {
    "text/plain", "application/x-www-form-urlencoded", "multipart/form-data; boundary=x", null
  };

  /**
   * The sync and SSE endpoints answer 415 to any body that is not declared JSON: a CORS-simple
   * request (which a cross-site page can make the browser send with the user's cookies) never
   * reaches an action. This is the control {@code CsrfExemption} relies on, so it must hold on
   * every adapter, not only where Spring's {@code @RequestBody} happens to give it for free.
   */
  public void refusesANonJsonBodyOnTheSyncAndSseEndpoints() throws Exception {
    for (String path :
        new String[] {"/hello/mateu/v3/sync/_no_route", "/hello/mateu/v3/sse/_no_route"}) {
      for (String contentType : SIMPLE_REQUEST_CONTENT_TYPES) {
        var status = postRaw(path, contentType, RQ);
        if (status != 415) {
          throw new AssertionError(
              path + " with Content-Type " + contentType + " answered " + status + ", not 415");
        }
      }
    }
    refusesEveryOtherSpellingOf(
        new String[] {
          "/hello/%6Dateu/v3/sync/_no_route",
          "/hello/mateu/%76%33/sse/_no_route",
          "/hello/mateu/v3/sync/_no_route;x=1",
          "/hello/mateu;x=1/v3/sync/_no_route",
          "/hello//mateu/v3/sync/_no_route",
          "/hello/mateu/v3/sync/_no_route/",
          "/hello/x/../mateu/v3/sync/_no_route",
          "/hello/MATEU/v3/sync/_no_route",
          "/yaml-parity/%6Dateu/v3/sync/_",
          "/yaml-parity/mateu/v3/sync/_",
          "/yaml-parity/mateu/v3/sync/_;x=1"
        },
        RQ);
  }

  /**
   * The spellings a router may still send to a Mateu handler — percent-encoded letters, {@code
   * ;matrix} parameters, doubled or trailing slashes, dot segments, another case — never run a
   * CORS-simple POST: each answers 415 or is not routed at all (4xx), but never 2xx. The guard used
   * to compare the RAW URI, and {@code POST /%6Dateu/mcp} with {@code text/plain} ran JSON-RPC on
   * MVC, WebFlux and Quarkus.
   */
  private static void refusesEveryOtherSpellingOf(String[] paths, String body) throws Exception {
    for (String path : paths) {
      for (String contentType : SIMPLE_REQUEST_CONTENT_TYPES) {
        var status = postRaw(path, contentType, body);
        if (status < 400) {
          throw new AssertionError(
              path
                  + " with Content-Type "
                  + contentType
                  + " answered "
                  + status
                  + ": a non-JSON body reached a handler");
        }
      }
    }
  }

  /** The same 415 on {@code POST /mateu/mcp} (with the endpoint enabled). */
  public void refusesANonJsonBodyOnTheMcpEndpoint() throws Exception {
    var call =
        "{\"jsonrpc\":\"2.0\",\"id\":7,\"method\":\"tools/call\",\"params\":"
            + "{\"name\":\"mateu_run_action\",\"arguments\":{\"route\":\"/hello\","
            + "\"actionId\":\"x\"}}}";
    for (String contentType : SIMPLE_REQUEST_CONTENT_TYPES) {
      var status = postRaw("/mateu/mcp", contentType, call);
      if (status != 415) {
        throw new AssertionError(
            "/mateu/mcp with Content-Type " + contentType + " answered " + status + ", not 415");
      }
    }
    refusesEveryOtherSpellingOf(
        new String[] {
          "/%6Dateu/mcp",
          "/%6dateu/%6Dcp",
          "/mateu/mcp;x=1",
          "/mateu;x=1/mcp",
          "//mateu/mcp",
          "/mateu//mcp",
          "/mateu/mcp/",
          "/x/../mateu/mcp",
          "/./mateu/mcp",
          "/MATEU/MCP"
        },
        call);
    // and a JSON one with parameters still works
    var status =
        postRaw(
            "/mateu/mcp",
            "application/json; charset=utf-8",
            "{\"jsonrpc\":\"2.0\",\"id\":1,\"method\":\"initialize\"}");
    if (status != 200) {
      throw new AssertionError("a JSON MCP call answered " + status);
    }
  }

  /** A POST with exactly this Content-Type header (none when null); answers the status. */
  private static int postRaw(String path, String contentType, String body) throws Exception {
    var builder =
        java.net.http.HttpRequest.newBuilder(
                URI.create("http://localhost:" + RestAssured.port + path))
            .timeout(java.time.Duration.ofSeconds(20))
            .POST(java.net.http.HttpRequest.BodyPublishers.ofString(body));
    if (contentType != null) {
      builder.header("Content-Type", contentType);
    }
    return HttpClient.newHttpClient()
        .send(builder.build(), HttpResponse.BodyHandlers.discarding())
        .statusCode();
  }

  /**
   * {@code POST /mateu/v3/upload} is routed on every adapter, takes the FILE as its body (a
   * non-JSON body is not refused with 415, unlike the other Mateu POSTs) and refuses anything
   * without a valid ticket with a JSON 403 — the ticket header is its CSRF guard. The pre-signed
   * target request is refused the same way.
   */
  public void refusesAnUploadWithoutAValidTicket() {
    given()
        .contentType("application/pdf")
        .header("X-Mateu-File-Name", "a.pdf")
        .body(new byte[] {1, 2, 3})
        .when()
        .post("/mateu/v3/upload")
        .then()
        .statusCode(403)
        .contentType(ContentType.JSON)
        .body("error", equalTo("Forbidden"));
    given()
        .contentType("text/plain")
        .header("X-Mateu-Upload-Ticket", "not.a-ticket")
        .header("X-Mateu-File-Name", "a.txt")
        .body("hello")
        .when()
        .post("/mateu/v3/upload")
        .then()
        .statusCode(403)
        .body("error", equalTo("Forbidden"));
    given()
        .contentType(ContentType.JSON)
        .header("X-Mateu-Upload-Ticket", "not.a-ticket")
        .body("{\"name\":\"a.pdf\",\"contentType\":\"application/pdf\",\"size\":3}")
        .when()
        .post("/mateu/v3/upload/target")
        .then()
        .statusCode(403)
        .body("error", equalTo("Forbidden"));
  }

  /**
   * The browser security headers ({@code mateu.security-headers.*}, defaults): the page and the API
   * both carry them, alike on every adapter.
   */
  public void sendsTheSecurityHeaders() {
    var expected =
        java.util.Map.of(
            "Content-Security-Policy",
            "object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'self'",
            "X-Content-Type-Options",
            "nosniff",
            "Referrer-Policy",
            "strict-origin-when-cross-origin",
            "Cross-Origin-Opener-Policy",
            "same-origin-allow-popups",
            "Permissions-Policy",
            "camera=(self), microphone=(self), geolocation=(self), payment=(), usb=(),"
                + " magnetometer=(), gyroscope=(), accelerometer=()");
    var page = given().accept("text/html").when().get("/hello").then().statusCode(200);
    var api =
        given()
            .contentType(ContentType.JSON)
            .body(RQ)
            .when()
            .post("/hello/mateu/v3/sync/_no_route")
            .then();
    expected.forEach(
        (name, value) -> {
          page.header(name, equalTo(value));
          api.header(name, equalTo(value));
        });
  }

  /** Without {@code mateu.cors.allowed-origins}, no origin is ever granted access. */
  public void grantsNoCrossOriginAccessByDefault() {
    for (String path : new String[] {"/hello/mateu/v3/sync/x", "/hello/mateu/v3/sse/x"}) {
      given()
          .header("Origin", OTHER_ORIGIN)
          .header("Access-Control-Request-Method", "POST")
          .header("Access-Control-Request-Headers", "content-type")
          .when()
          .options(path)
          .then()
          .header("Access-Control-Allow-Origin", nullValue())
          .header("Access-Control-Allow-Credentials", nullValue());
    }
    given()
        .header("Origin", OTHER_ORIGIN)
        .contentType(ContentType.JSON)
        .body(RQ)
        .when()
        .post("/hello/mateu/v3/sync/_no_route")
        .then()
        .header("Access-Control-Allow-Origin", nullValue());
    // the bundle is a GET, and its own controller: no per-endpoint grant, on or off
    System.setProperty(BUNDLE_ENDPOINT_ENABLED, "true");
    try {
      given()
          .header("Origin", OTHER_ORIGIN)
          .header("Access-Control-Request-Method", "GET")
          .when()
          .options("/mateu/v3/bundle")
          .then()
          .header("Access-Control-Allow-Origin", nullValue());
      given()
          .header("Origin", OTHER_ORIGIN)
          .when()
          .get("/mateu/v3/bundle")
          .then()
          .header("Access-Control-Allow-Origin", nullValue());
    } finally {
      System.clearProperty(BUNDLE_ENDPOINT_ENABLED);
    }
  }

  /**
   * With {@code mateu.cors.allowed-origins=}{@value #ALLOWED_ORIGIN}: a preflight from it is
   * answered (sync AND sse paths), one from any other origin is not, and the actual response
   * carries the header.
   */
  public void grantsCrossOriginAccessToTheAllowList() {
    for (String path : new String[] {"/hello/mateu/v3/sync/x", "/hello/mateu/v3/sse/x"}) {
      given()
          .header("Origin", ALLOWED_ORIGIN)
          .header("Access-Control-Request-Method", "POST")
          .header("Access-Control-Request-Headers", "content-type")
          .when()
          .options(path)
          .then()
          .statusCode(200)
          .header("Access-Control-Allow-Origin", equalTo(ALLOWED_ORIGIN))
          .header("Access-Control-Allow-Methods", containsString("POST"))
          .header("Access-Control-Allow-Credentials", nullValue());
      given()
          .header("Origin", OTHER_ORIGIN)
          .header("Access-Control-Request-Method", "POST")
          .when()
          .options(path)
          .then()
          .header("Access-Control-Allow-Origin", nullValue());
    }
    given()
        .header("Origin", ALLOWED_ORIGIN)
        .contentType(ContentType.JSON)
        .body(RQ)
        .when()
        .post("/hello/mateu/v3/sync/_no_route")
        .then()
        .statusCode(200)
        .header("Access-Control-Allow-Origin", equalTo(ALLOWED_ORIGIN))
        // a cross-origin renderer must be able to read the build id
        .header("Access-Control-Expose-Headers", containsString("X-Mateu-Build"));
  }

  /** {@code POST /mateu/mcp} does not exist unless {@code mateu.mcp.enabled=true}. */
  public void servesNoMcpByDefault() {
    given()
        .contentType(ContentType.JSON)
        .body("{\"jsonrpc\":\"2.0\",\"id\":1,\"method\":\"initialize\"}")
        .when()
        .post("/mateu/mcp")
        .then()
        .statusCode(not(equalTo(200)));
  }

  /** With {@code mateu.mcp.enabled=true} the MCP endpoint answers JSON-RPC. */
  public void servesMcpWhenEnabled() {
    given()
        .contentType(ContentType.JSON)
        .body("{\"jsonrpc\":\"2.0\",\"id\":1,\"method\":\"initialize\"}")
        .when()
        .post("/mateu/mcp")
        .then()
        .statusCode(200)
        .body(containsString("protocolVersion"));
    given()
        .contentType(ContentType.JSON)
        .body("{\"jsonrpc\":\"2.0\",\"method\":\"notifications/initialized\"}")
        .when()
        .post("/mateu/mcp")
        .then()
        .statusCode(202);
    // a body that is not JSON is a JSON-RPC parse error, not an HTTP failure
    given()
        .contentType(ContentType.JSON)
        .body("{not json")
        .when()
        .post("/mateu/mcp")
        .then()
        .statusCode(200)
        .body(containsString("-32700"));
    // the authoring plane: the resources ship in the app, and validation reaches the app's
    // validator through its own sync path (the reserved __validate__ action)
    given()
        .contentType(ContentType.JSON)
        .body("{\"jsonrpc\":\"2.0\",\"id\":2,\"method\":\"resources/list\"}")
        .when()
        .post("/mateu/mcp")
        .then()
        .statusCode(200)
        .body(containsString("mateu://schema/specs"));
    mcpToolCall(
            "mateu_validate_uidl",
            "{\"yaml\":\"type: FormField\\nid: price\\ndataType: decimal\\n\"}")
        .body(containsString("invalid_value"))
        .body(containsString("\\\"line\\\" : 3"));
  }

  private static io.restassured.response.ValidatableResponse mcpToolCall(
      String tool, String arguments) {
    return given()
        .contentType(ContentType.JSON)
        .body(
            "{\"jsonrpc\":\"2.0\",\"id\":7,\"method\":\"tools/call\",\"params\":{\"name\":\""
                + tool
                + "\",\"arguments\":"
                + arguments
                + "}}")
        .when()
        .post("/mateu/mcp")
        .then()
        .statusCode(200);
  }

  /**
   * With {@code mateu.mcp.enabled=true}, a tool call goes through the same authorization and error
   * boundary as the sync endpoint: an anonymous agent describing {@code /restricted} does not see
   * the {@code @EyesOnly} field, cannot run its restricted action, and a failing action answers the
   * generic text — never the exception's message.
   */
  public void mcpToolCallsApplyTheSameRbacAndErrorBoundary() {
    mcpToolCall("mateu_describe_screen", "{\"route\":\"restricted\"}")
        .body(containsString("visibleField"))
        .body(not(containsString("adminOnlyField")))
        .body(not(containsString("top-secret")));
    mcpToolCall("mateu_run_action", "{\"route\":\"restricted\",\"actionId\":\"adminAction\"}")
        .body(containsString("isError"))
        .body(not(containsString("admin action ran")));
    mcpToolCall("mateu_run_action", "{\"route\":\"failing\",\"actionId\":\"explode\"}")
        .body(containsString("Something went wrong"))
        .body(not(containsString("hunter2")));
  }

  /**
   * The live-reload endpoints ({@code GET /mateu/dev/events}, {@code POST /mateu/dev/reload}) do
   * not exist unless {@code mateu.dev=true}.
   */
  public void servesNoDevEndpointsByDefault() {
    given()
        .accept("text/event-stream")
        .when()
        .get("/mateu/dev/events")
        .then()
        .statusCode(not(equalTo(200)));
    given().when().post("/mateu/dev/reload").then().statusCode(not(equalTo(204)));
  }

  /**
   * With {@code mateu.dev=true}: the index announces the event stream ({@code <meta
   * name="mateu-dev">}), the stream opens with a {@code hello} carrying the boot id, and {@code
   * POST /mateu/dev/reload} answers 204 and is pushed to the open stream as a {@code reload} event
   * — with the {@code scope=app} it was asked with.
   */
  public void servesDevEndpointsWhenEnabled() throws Exception {
    given()
        .accept("text/html")
        .when()
        .get("/hello")
        .then()
        .statusCode(200)
        .body(containsString("name=\"mateu-dev\""));
    var client = HttpClient.newHttpClient();
    var request =
        java.net.http.HttpRequest.newBuilder(
                URI.create("http://localhost:" + RestAssured.port + "/mateu/dev/events"))
            .header("Accept", "text/event-stream")
            .GET()
            .build();
    ExecutorService executor = Executors.newSingleThreadExecutor();
    try {
      var response =
          executor
              .submit(() -> client.send(request, HttpResponse.BodyHandlers.ofLines()))
              .get(20, TimeUnit.SECONDS);
      if (response.statusCode() != 200) {
        throw new AssertionError("dev events answered " + response.statusCode());
      }
      var contentType = response.headers().firstValue("Content-Type").orElse("");
      if (!contentType.startsWith("text/event-stream")) {
        throw new AssertionError("dev events content type: " + contentType);
      }
      try (var lines = response.body()) {
        var it = lines.iterator();
        var hello = nextData(executor, it);
        if (!hello.contains("\"hello\"") || !hello.contains("bootId")) {
          throw new AssertionError("first dev event was not a hello: " + hello);
        }
        given().when().post("/mateu/dev/reload").then().statusCode(204);
        String event = nextEvent(executor, it);
        if (!event.contains("\"reload\"")) {
          throw new AssertionError("reload was not pushed to the stream: " + event);
        }
        // the IDE asks for a whole-app re-render with ?scope=app
        given().queryParam("scope", "app").when().post("/mateu/dev/reload").then().statusCode(204);
        event = nextEvent(executor, it);
        if (!event.contains("\"reload\"") || !event.contains("\"scope\":\"app\"")) {
          throw new AssertionError("an app-scoped reload was not pushed as such: " + event);
        }
      }
    } finally {
      executor.shutdownNow();
    }
  }

  /**
   * With {@code mateu.mcp.enabled=true} and {@code mateu.mcp.push.enabled=true} (live UI push): a
   * UI session opens its channel ({@code _agent-channel}) over THIS adapter's SSE endpoint, asks
   * for a pairing code over its sync endpoint, an anonymous MCP caller pairs with it and pushes a
   * screen — and the screen arrives on the open stream as an {@code AgentPush} {@code
   * render-screen}.
   */
  public void pushesUiToALiveSessionOverTheSseStream() throws Exception {
    var sessionId = "parity-" + System.nanoTime();
    var parameters =
        "{\"sessionId\":\""
            + sessionId
            + "\",\"secret\":\"parity-secret\",\"route\":\"/hello\",\"renderer\":\"parity\"}";
    var channel =
        "{\"route\":\"/hello\",\"actionId\":\"_agent-channel\",\"componentState\":{},"
            + "\"appState\":{},\"parameters\":"
            + parameters
            + "}";
    var client = HttpClient.newHttpClient();
    var request =
        java.net.http.HttpRequest.newBuilder(
                URI.create(
                    "http://localhost:" + RestAssured.port + "/hello/mateu/v3/sse/_no_route"))
            .header("Accept", "text/event-stream")
            .header("Content-Type", "application/json")
            .POST(java.net.http.HttpRequest.BodyPublishers.ofString(channel))
            .build();
    ExecutorService executor = Executors.newSingleThreadExecutor();
    try {
      var response =
          executor
              .submit(() -> client.send(request, HttpResponse.BodyHandlers.ofLines()))
              .get(20, TimeUnit.SECONDS);
      if (response.statusCode() != 200) {
        throw new AssertionError("the agent channel answered " + response.statusCode());
      }
      try (var lines = response.body()) {
        var it = lines.iterator();
        var status = nextData(executor, it);
        if (!status.contains("AgentPush") || !status.contains("mateu-agent-status")) {
          throw new AssertionError("the channel did not start with its status: " + status);
        }
        var pairing =
            given()
                .contentType(ContentType.JSON)
                .body(
                    "{\"route\":\"/hello\",\"actionId\":\"_agent-pair\",\"componentState\":{},"
                        + "\"appState\":{},\"parameters\":"
                        + parameters
                        + "}")
                .when()
                .post("/hello/mateu/v3/sync/_no_route")
                .then()
                .statusCode(200)
                .extract()
                .asString();
        var code = pairing.replaceAll("(?s).*\"code\"\\s*:\\s*\"([A-Z0-9-]+)\".*", "$1");
        if (!code.matches("[A-Z0-9]{4}-[A-Z0-9]{4}")) {
          throw new AssertionError("no pairing code in " + pairing);
        }
        var paired =
            mcpToolCall("mateu_pair_session", "{\"code\":\"" + code + "\"}").extract().asString();
        var handle =
            paired.replaceAll(
                "(?s).*\\\\\"session\\\\\"\\s*:\\s*\\\\\"([A-Za-z0-9_-]+)\\\\\".*", "$1");
        if (handle.equals(paired)) {
          throw new AssertionError("pairing did not answer a session: " + paired);
        }
        mcpToolCall(
                "mateu_push_ui",
                "{\"session\":\""
                    + handle
                    + "\",\"yaml\":\"type: Text\\ntext: Pushed by an agent\\n\",\"target\":\"drawer\"}")
            .body(containsString("\\\"delivered\\\" : true"));
        // the pairing's status comes first, maybe a heartbeat: read on until the screen
        String event = "";
        for (int i = 0; i < 10 && !event.contains("render-screen"); i++) {
          event = nextData(executor, it);
        }
        if (!event.contains("render-screen") || !event.contains("Pushed by an agent")) {
          throw new AssertionError("the pushed screen did not reach the stream: " + event);
        }
      }
    } finally {
      executor.shutdownNow();
    }
  }

  /**
   * The next event that is not a ping, within 30 s: pings keep arriving, so a lost event used to
   * keep this waiting until the CI job's timeout instead of failing.
   */
  private static String nextEvent(ExecutorService executor, Iterator<String> lines)
      throws Exception {
    long deadline = System.nanoTime() + TimeUnit.SECONDS.toNanos(30);
    while (System.nanoTime() < deadline) {
      var event = nextData(executor, lines);
      if (!event.contains("\"ping\"")) {
        return event;
      }
    }
    throw new AssertionError("only pings for 30 s: the event was not pushed to the stream");
  }

  private static String nextData(ExecutorService executor, Iterator<String> lines)
      throws Exception {
    var reading =
        executor.submit(
            () -> {
              while (lines.hasNext()) {
                var line = lines.next();
                if (line.startsWith("data:")) {
                  return line.substring(5).trim();
                }
              }
              throw new AssertionError("dev event stream ended");
            });
    try {
      return reading.get(20, TimeUnit.SECONDS);
    } catch (java.util.concurrent.TimeoutException e) {
      // stop the reader BEFORE the stream is closed: closing it under a blocked read never returns
      executor.shutdownNow();
      throw new AssertionError("no dev event within 20 s", e);
    }
  }

  /**
   * {@code @UI("/rooms/:id")}: the page, its deep links and its actions live at the concrete
   * address ({@code /rooms/7}), the field {@code id} takes the value, and the UIs at {@code
   * /rooms/new} and {@code /rooms} keep answering their own paths. The fixtures are {@code
   * RoomPage}, {@code NewRoom} and {@code Rooms}.
   */
  public void servesAUiWithAPathParameter(String roomPageType) {
    var pages =
        java.util.Map.of(
            "/rooms/7", "/rooms/7",
            "/rooms/7/some/link", "/rooms/7",
            "/rooms/Jos%C3%A9", "/rooms/Jos%C3%A9",
            "/rooms/ana.perez", "/rooms/ana.perez",
            "/rooms/new", "/rooms/new",
            "/rooms/new/some/link", "/rooms/new",
            "/rooms", "/rooms");
    pages.forEach(
        (path, baseUrl) ->
            given()
                .urlEncodingEnabled(false)
                .accept("text/html")
                .when()
                .get(path)
                .then()
                .statusCode(200)
                .body(containsString("<mateu-ui baseUrl=\"" + baseUrl + "\"")));
    // a file is no room
    given()
        .accept("text/html")
        .when()
        .get("/rooms/logo.png")
        .then()
        .body(not(containsString("/rooms/logo.png")));
    // not a plain segment: never in a page (404, or a deep link of /rooms where it does not match)
    for (String path : new String[] {"/rooms/a'b", "/rooms/a&b"}) {
      given()
          .urlEncodingEnabled(false)
          .accept("text/html")
          .when()
          .get(path)
          .then()
          .body(not(containsString("baseUrl=\"/rooms/")));
    }
    given()
        .when()
        .get("/rooms/7/mateu/v3/pwa/sw.js")
        .then()
        .statusCode(200)
        .header("Service-Worker-Allowed", equalTo("/rooms/7"));

    for (String route : new String[] {"", "/some/link"}) {
      assertRoom("/rooms/7", route, "One room", "\"id\":\"7\"");
    }
    assertRoom("/rooms/Jos%C3%A9", "", "One room", "\"id\":\"José\"");
    assertRoom("/rooms/new", "", "A new room", "");
    assertRoom("/rooms", "", "All the rooms", "");

    // the action gets it from the address too, whatever the state brings
    for (String operation : new String[] {"sync", "sse"}) {
      given()
          .contentType(ContentType.JSON)
          .body(
              "{\"route\": \"\", \"consumedRoute\": \"\", \"actionId\": \"open\","
                  + " \"serverSideType\": \""
                  + roomPageType
                  + "\", \"componentState\": {}, \"parameters\": {}, \"appState\": {}}")
          .when()
          .post("/rooms/7/mateu/v3/" + operation + "/_no_route")
          .then()
          .statusCode(200)
          .body(containsString("opened room 7"));
    }
  }

  private static void assertRoom(String mount, String route, String title, String state) {
    var body =
        given()
            .urlEncodingEnabled(false)
            .contentType(ContentType.JSON)
            .body(
                "{\"route\": \""
                    + route
                    + "\", \"consumedRoute\": \"_empty\", \"actionId\": \"\","
                    + " \"componentState\": {}, \"parameters\": {}, \"appState\": {}}")
            .when()
            .post(mount + "/mateu/v3/sync/_no_route")
            .then()
            .statusCode(200)
            .extract()
            .asByteArray();
    var json = new String(body, java.nio.charset.StandardCharsets.UTF_8);
    if (!json.contains(title) || !json.contains(state)) {
      throw new AssertionError(mount + " + '" + route + "' answered " + json);
    }
  }

  /** A deep link under a UI answers that UI's index page. */
  public void answersDeepLinksWithTheIndex() {
    given()
        .accept("text/html")
        .when()
        .get("/hello/some/deep/link")
        .then()
        .statusCode(200)
        .body(containsString("<mateu-ui baseUrl=\"/hello\""));
  }

  /**
   * A deep link whose record id carries a space, an accent, a {@code +}, {@code ~}, {@code :} or
   * {@code @} answers the index like any other (Micronaut answered 404 for them).
   */
  public void answersDeepLinksWithEncodedSegments() {
    given()
        .urlEncodingEnabled(false)
        .accept("text/html")
        .when()
        .get("/hello/stays/Jos%C3%A9%20A+B~c:d@e")
        .then()
        .statusCode(200)
        .body(containsString("<mateu-ui baseUrl=\"/hello\""));
  }

  /**
   * A deep link whose record id carries a DOT ({@code /people/ana.perez}, {@code /versions/1.2}) is
   * a route, not a file ({@code io.mateu.core.infra.SpaFallback#NOT_AN_ASSET}): it answers the
   * index like any other. Each adapter wires the fallback with its own regex (a Spring filter,
   * Micronaut URI templates, JAX-RS {@code @Path}, Vert.x routes), so the rule is pinned on each. A
   * path ending in an asset's extension is still a file, never the index.
   */
  public void answersADottedIdDeepLinkWithTheIndex() {
    for (String path : new String[] {"/hello/people/ana.perez", "/hello/versions/1.2"}) {
      given()
          .accept("text/html")
          .when()
          .get(path)
          .then()
          .statusCode(200)
          .body(containsString("<mateu-ui baseUrl=\"/hello\""));
    }
    var asset = given().accept("text/html").when().get("/hello/people/missing.js");
    if (asset.getStatusCode() == 200
        && String.valueOf(asset.getContentType()).startsWith("text/html")
        && asset.getBody().asString().contains("<mateu-ui")) {
      throw new AssertionError("a missing script was answered with the index page");
    }
  }

  /**
   * A DATA fetch of a path nobody serves (a REST source pointing at an endpoint that does not exist
   * yet) is NOT answered with the index page: a 200 of HTML made the missing endpoint look like an
   * empty one, with nothing in any log. Only a navigation (Accept: text/html) gets the index.
   */
  public void doesNotAnswerADataFetchWithTheIndex() {
    var response =
        given().accept("application/json, text/plain, */*").when().get("/hello/some/deep/link");
    var contentType = String.valueOf(response.getContentType());
    if (response.getStatusCode() == 200 && contentType.startsWith("text/html")) {
      throw new AssertionError(
          "a data fetch of an unknown path was answered with the index page: " + contentType);
    }
  }

  /**
   * {@code GET <baseUrl>/mateu/v3/manifest}: the Mateu mobile app's manifest, public and cacheable,
   * the same JSON on every adapter ({@code io.mateu.core.infra.MobileManifest}) — also for a
   * request that asks for HTML, which must never get the index page. The fixture is
   * {@code @UI("/plain") @Title("Plain form")} with no {@code @MobileApp} and no {@code
   * mateu.mobile.*} settings.
   */
  public void servesTheMobileManifest() {
    for (String accept : new String[] {"application/json", "text/html"}) {
      given()
          .accept(accept)
          .when()
          .get("/plain/mateu/v3/manifest")
          .then()
          .statusCode(200)
          .header("Content-Type", startsWith("application/json"))
          .header("Cache-Control", equalTo("public, max-age=300"))
          .header("X-Content-Type-Options", equalTo("nosniff"))
          .body(
              equalTo(
                  "{\"name\":\"Plain form\",\"shortName\":\"Plain form\",\"wireVersion\":\"3.0\","
                      + "\"minAppVersion\":\"1.0.0\"}"));
    }
  }

  /**
   * The sign-in providers ({@code io.mateu.core.infra.security.SignInProviders}) reach the served
   * page as {@code <meta name="mateu-auth">} (the web ones) and the mobile manifest as its {@code
   * auth} block — the same on every adapter, since the page and the manifest are core's.
   */
  public void offersTheSignInProviders() {
    withSignInProviders(
        () -> {
          given()
              .accept("text/html")
              .when()
              .get("/plain")
              .then()
              .statusCode(200)
              .body(containsString(SIGN_IN_META));
          given()
              .accept("application/json")
              .when()
              .get("/plain/mateu/v3/manifest")
              .then()
              .statusCode(200)
              .body(containsString(SIGN_IN_MANIFEST));
        });
  }

  /** {@link #offersTheSignInProviders()} on the YAML mount fixture ({@value #YAML_MOUNT}). */
  public void offersTheSignInProvidersOnAYamlMount() {
    withSignInProviders(
        () ->
            given()
                .accept("text/html")
                .when()
                .get(YAML_MOUNT)
                .then()
                .statusCode(200)
                .body(containsString(SIGN_IN_META)));
  }

  private static final String SIGN_IN_META =
      "<meta name=\"mateu-auth\" content=\"{&quot;loginOnStart&quot;:true,&quot;providers&quot;:"
          + "[{&quot;id&quot;:&quot;github&quot;,&quot;type&quot;:&quot;redirect&quot;,"
          + "&quot;label&quot;:&quot;GitHub&quot;,&quot;icon&quot;:&quot;github&quot;,"
          + "&quot;url&quot;:&quot;/oauth2/authorization/github&quot;,"
          + "&quot;platforms&quot;:[&quot;web&quot;]}]}\">";

  private static final String SIGN_IN_MANIFEST =
      "\"auth\":{\"loginOnStart\":true,\"providers\":[{\"id\":\"github\",\"type\":\"redirect\","
          + "\"label\":\"GitHub\",\"icon\":\"github\",\"url\":\"/oauth2/authorization/github\","
          + "\"platforms\":[\"web\"]}]}";

  private static void withSignInProviders(Runnable check) {
    System.setProperty("mateu.auth.providers", "github");
    try {
      check.run();
    } finally {
      System.clearProperty("mateu.auth.providers");
    }
  }

  /**
   * The server half of a {@code bff} sign-in provider ({@code BffAuthEndpoint}) is routed on every
   * adapter and behaves alike: the served page offers it (no secret on the wire); login sends the
   * browser to the provider with PKCE and binds the attempt with an HttpOnly state cookie; the
   * callback redeems the code as a confidential client and sets an HttpOnly {@code SameSite=Strict}
   * handle; a refresh needs {@code X-Mateu-Bff: 1} and rotates the handle; a replayed handle
   * revokes the whole session; logout answers the end-session URL.
   */
  public void runsTheBffSignInFlow() throws Exception {
    try (var idp = FakeOidcProvider.start()) {
      var settings =
          java.util.Map.of(
              "mateu.auth.providers",
              "sso",
              "mateu.auth.providers.sso.type",
              "bff",
              "mateu.auth.providers.sso.issuer",
              idp.issuer(),
              "mateu.auth.providers.sso.client-id",
              FakeOidcProvider.CLIENT_ID,
              "mateu.auth.providers.sso.client-secret",
              FakeOidcProvider.CLIENT_SECRET,
              "mateu.auth.bff.grace-seconds",
              "0");
      settings.forEach(System::setProperty);
      try {
        given()
            .accept("text/html")
            .when()
            .get("/plain")
            .then()
            .statusCode(200)
            .body(containsString("&quot;type&quot;:&quot;bff&quot;"))
            .body(containsString("&quot;url&quot;:&quot;/mateu/auth/bff/sso/login&quot;"))
            .body(not(containsString(FakeOidcProvider.CLIENT_SECRET)));

        var login =
            given()
                .redirects()
                .follow(false)
                .queryParam("returnTo", "/plain")
                .when()
                .get("/mateu/auth/bff/sso/login")
                .then()
                .statusCode(302)
                .extract();
        var authorize = URI.create(login.header("Location"));
        assertThat(login.header("Location"), startsWith(idp.issuer() + "/auth?"));
        var query = queryOf(authorize.getRawQuery());
        assertThat(query.get("code_challenge_method"), equalTo("S256"));
        assertThat(query.get("client_id"), equalTo(FakeOidcProvider.CLIENT_ID));
        assertThat(setCookie(login, "mateu_bff_state"), containsString("HttpOnly"));

        var back =
            given()
                .redirects()
                .follow(false)
                .cookie("mateu_bff_state", query.get("state"))
                .queryParam("state", query.get("state"))
                .queryParam("code", idp.code(query.get("redirect_uri"), query.get("nonce")))
                .when()
                .get("/mateu/auth/bff/callback")
                .then()
                .statusCode(302)
                .extract();
        assertThat(back.header("Location"), endsWithPath("/plain"));
        var handleCookie = setCookie(back, "mateu_bff");
        assertThat(handleCookie, containsString("HttpOnly"));
        assertThat(handleCookie, containsString("SameSite=Strict"));
        assertThat(handleCookie, containsString("Path=/mateu/auth/bff"));
        var h1 = valueOf(handleCookie);

        var origin = "http://localhost:" + RestAssured.port;
        var refreshed =
            given()
                .header("X-Mateu-Bff", "1")
                .header("Origin", origin)
                .cookie("mateu_bff", h1)
                .when()
                .post("/mateu/auth/bff/refresh")
                .then()
                .statusCode(200)
                .body("accessToken", equalTo("access-1"))
                .body("provider", equalTo("sso"))
                .extract();
        var h2 = valueOf(setCookie(refreshed, "mateu_bff"));
        assertThat(h2, not(equalTo(h1)));

        given()
            .header("Origin", origin)
            .cookie("mateu_bff", h2)
            .when()
            .post("/mateu/auth/bff/refresh")
            .then()
            .statusCode(403);

        given()
            .header("X-Mateu-Bff", "1")
            .header("Origin", origin)
            .cookie("mateu_bff", h1)
            .when()
            .post("/mateu/auth/bff/refresh")
            .then()
            .statusCode(401)
            .body("error", equalTo("reuse_detected"));
        given()
            .header("X-Mateu-Bff", "1")
            .header("Origin", origin)
            .cookie("mateu_bff", h2)
            .when()
            .post("/mateu/auth/bff/refresh")
            .then()
            .statusCode(401);
        assertThat(idp.revoked.contains("refresh-1"), equalTo(true));

        given()
            .header("X-Mateu-Bff", "1")
            .header("Origin", origin)
            .when()
            .post("/mateu/auth/bff/logout")
            .then()
            .statusCode(200);
      } finally {
        settings.keySet().forEach(System::clearProperty);
      }
    }
  }

  private static org.hamcrest.Matcher<String> endsWithPath(String path) {
    return org.hamcrest.Matchers.endsWith(path);
  }

  private static String setCookie(
      io.restassured.response.ExtractableResponse<?> response, String name) {
    return response.headers().getValues("Set-Cookie").stream()
        .filter(c -> c.startsWith(name + "="))
        .findFirst()
        .orElse("");
  }

  private static String valueOf(String setCookie) {
    var semi = setCookie.indexOf(';');
    return setCookie.substring(setCookie.indexOf('=') + 1, semi < 0 ? setCookie.length() : semi);
  }

  private static java.util.Map<String, String> queryOf(String raw) {
    var out = new java.util.LinkedHashMap<String, String>();
    for (var pair : raw.split("&")) {
      int eq = pair.indexOf('=');
      out.put(
          java.net.URLDecoder.decode(
              pair.substring(0, eq), java.nio.charset.StandardCharsets.UTF_8),
          java.net.URLDecoder.decode(
              pair.substring(eq + 1), java.nio.charset.StandardCharsets.UTF_8));
    }
    return out;
  }

  /**
   * Every UI is an installable app ({@code io.mateu.core.infra.Pwa}): its page links the web app
   * manifest and registers the service worker, and {@code <baseUrl>/mateu/v3/pwa/} serves the
   * manifest (derived like the mobile one), the worker (allowed to control the whole UI), the
   * registration script and the default icons — never the index page, whatever the request accepts;
   * an unknown file is a 404.
   */
  public void servesTheInstallableApp() {
    servesTheInstallableApp("/plain", "Plain form");
  }

  /**
   * Behind a reverse proxy that serves the app at {@code /crm/} and strips the prefix, the page is
   * written for the PUBLIC path ({@code io.mateu.core.infra.PublicBase}): the renderer's assets,
   * the root's {@code baseUrl} (every API call and the address bar derive from it) and the
   * installable-app links carry the prefix the proxy sent in {@code X-Forwarded-Prefix} — once
   * {@code mateu.trust-forwarded-prefix=true}; without it the header is ignored (it may come from
   * the client). The PWA files answer the public scope too.
   */
  public void servesThePageUnderAForwardedPrefix() {
    // ignored unless trusted
    given()
        .accept("text/html")
        .header("X-Forwarded-Prefix", "/crm")
        .when()
        .get("/plain")
        .then()
        .statusCode(200)
        .body(containsString("<mateu-ui baseUrl=\"/plain\""))
        .body(not(containsString("/crm/")));
    System.setProperty(TRUST_FORWARDED_PREFIX, "true");
    try {
      servesUnderTheForwardedPrefix("/plain");
      // a value that is not a plain path never reaches the markup
      given()
          .accept("text/html")
          .header("X-Forwarded-Prefix", "/\"><script>alert(1)</script>")
          .when()
          .get("/plain")
          .then()
          .statusCode(200)
          .body(containsString("<mateu-ui baseUrl=\"/plain\""))
          .body(not(containsString("alert(1)")));
    } finally {
      System.clearProperty(TRUST_FORWARDED_PREFIX);
    }
  }

  /** {@link #servesThePageUnderAForwardedPrefix()} for the YAML mount fixture. */
  public void servesAYamlMountUnderAForwardedPrefix() {
    System.setProperty(TRUST_FORWARDED_PREFIX, "true");
    try {
      servesUnderTheForwardedPrefix(YAML_MOUNT);
    } finally {
      System.clearProperty(TRUST_FORWARDED_PREFIX);
    }
  }

  private static final String TRUST_FORWARDED_PREFIX = "mateu.trust-forwarded-prefix";

  private static void servesUnderTheForwardedPrefix(String baseUrl) {
    var page =
        given()
            .accept("text/html")
            .header("X-Forwarded-Prefix", "/crm")
            .when()
            .get(baseUrl)
            .then()
            .statusCode(200)
            .extract()
            .asString();
    if (!page.contains("<mateu-ui baseUrl=\"/crm" + baseUrl + "\"")
        || !page.contains("publicBase=\"/crm\"")
        || !page.contains("href=\"/crm/assets/mateu-icon.svg\"")
        || page.contains("=\"/assets/")
        || !page.contains("href=\"/crm" + baseUrl + "/mateu/v3/pwa/manifest.webmanifest\"")) {
      throw new AssertionError("the page of " + baseUrl + " is not under /crm:\n" + page);
    }
    given()
        .header("X-Forwarded-Prefix", "/crm")
        .when()
        .get(baseUrl + "/mateu/v3/pwa/sw.js")
        .then()
        .statusCode(200)
        .header("Service-Worker-Allowed", equalTo("/crm" + baseUrl));
  }

  /** {@link #servesTheInstallableApp()} for the YAML mount fixture ({@value #YAML_MOUNT}). */
  public void servesAYamlMountsInstallableApp() {
    servesTheInstallableApp(YAML_MOUNT, YAML_MOUNT_TITLE);
  }

  private void servesTheInstallableApp(String baseUrl, String name) {
    given()
        .accept("text/html")
        .when()
        .get(baseUrl)
        .then()
        .statusCode(200)
        .body(
            containsString(
                "<link rel=\"manifest\" href=\""
                    + baseUrl
                    + "/mateu/v3/pwa/manifest.webmanifest\" crossorigin=\"use-credentials\">"))
        .body(containsString("<script src=\"" + baseUrl + "/mateu/v3/pwa/register.js\""))
        .body(containsString("data-scope=\"" + baseUrl + "\""));
    for (String accept : new String[] {"application/manifest+json", "text/html"}) {
      given()
          .accept(accept)
          .when()
          .get(baseUrl + "/mateu/v3/pwa/manifest.webmanifest")
          .then()
          .statusCode(200)
          .header("Content-Type", startsWith("application/manifest+json"))
          .header("X-Content-Type-Options", equalTo("nosniff"))
          .body(
              startsWith(
                  "{\"id\":\""
                      + baseUrl
                      + "\",\"name\":\""
                      + name
                      + "\",\"short_name\":\""
                      + name
                      + "\",\"start_url\":\""
                      + baseUrl
                      + "\",\"scope\":\""
                      + baseUrl
                      + "\",\"display\":\"standalone\""));
    }
    given()
        .when()
        .get(baseUrl + "/mateu/v3/pwa/sw.js")
        .then()
        .statusCode(200)
        .header("Content-Type", startsWith("text/javascript"))
        .header("Service-Worker-Allowed", equalTo(baseUrl))
        .header("Cache-Control", equalTo("no-cache"))
        .body(containsString("networkFirst"));
    given()
        .when()
        .get(baseUrl + "/mateu/v3/pwa/register.js")
        .then()
        .statusCode(200)
        .header("Content-Type", startsWith("text/javascript"));
    given()
        .when()
        .get(baseUrl + "/mateu/v3/pwa/icon-512.png")
        .then()
        .statusCode(200)
        .header("Content-Type", equalTo("image/png"));
    given().when().get(baseUrl + "/mateu/v3/pwa/nope.js").then().statusCode(404);
  }

  /**
   * Mateu's own settings are read from the FRAMEWORK's configuration ({@code
   * application.properties} / {@code application.yml} / MicroProfile Config), not only from JVM
   * system properties and environment variables: run with {@code
   * mateu.mobile.min-app-version=2.5.0} set there, the manifest carries it. (Before, {@code
   * mateu.actions.strict}, {@code mateu.errors.detailed} & co. written in {@code
   * application.properties} were silently ignored.)
   */
  public void readsMateuSettingsFromTheFrameworkConfiguration() {
    given()
        .accept("application/json")
        .when()
        .get("/plain/mateu/v3/manifest")
        .then()
        .statusCode(200)
        .body(containsString("\"minAppVersion\":\"2.5.0\""));
  }

  /**
   * {@code GET /mateu/v3/bundle}: the static bundle rendered live ({@code MateuBundleExporter}) —
   * the {@code manifest.json} the {@code mateu:bundle} goal writes, with an entry per served
   * {@code @UI} — with and without the parameterised routes, the same body on a second (cached)
   * request. The body is parsed, not only searched: it is a JSON object whose {@code entries} list
   * is not empty and which never carries the {@code error} member of the failure answer ({@code
   * io.mateu.core.infra.BundleEndpoint}, shared by every adapter); with {@code ?params=true} it
   * bundles at least every route the plain variant does.
   */
  public void servesTheRuntimeBundle() {
    // off unless asked for: it renders every screen for whoever calls it
    given().when().get("/mateu/v3/bundle").then().statusCode(404);
    System.setProperty(BUNDLE_ENDPOINT_ENABLED, "true");
    try {
      int plainEntries = -1;
      for (String params : new String[] {"false", "true"}) {
        var response =
            given()
                .queryParam("params", params)
                .when()
                .get("/mateu/v3/bundle")
                .then()
                .statusCode(200)
                .header("Content-Type", startsWith("application/json"))
                .body(containsString("Plain form"))
                .body("error", nullValue())
                .body("entries.size()", greaterThan(0))
                .extract();
        String first = response.asString();
        int entries = response.jsonPath().getList("entries").size();
        if (plainEntries < 0) {
          plainEntries = entries;
        } else {
          assertThat(
              "entries bundled with ?params=true", entries, greaterThanOrEqualTo(plainEntries));
        }
        given()
            .queryParam("params", params)
            .when()
            .get("/mateu/v3/bundle")
            .then()
            .statusCode(200)
            .body(equalTo(first));
      }
    } finally {
      System.clearProperty(BUNDLE_ENDPOINT_ENABLED);
    }
  }

  /**
   * A streamed action is cancelled when its client goes away. Quarkus and Micronaut used to keep it
   * running to its end, buffering everything it produced. The fixture's {@code liveFeed} ticks
   * forever and notes its cancellation; {@code feedCancelled} reports it.
   */
  public void cancelsTheWorkWhenTheStreamsClientLeaves() throws Exception {
    cancelsTheWorkWhenTheStreamsClientLeaves(java.util.Map.of());
  }

  /**
   * As above, for a caller bringing {@code headers} (on Helidon MP, credentials only JAX-RS reads:
   * the stream is answered through Jersey, and must still be LIVE — the first tick of a feed that
   * never ends only arrives if nothing buffers it).
   */
  public void cancelsTheWorkWhenTheStreamsClientLeaves(java.util.Map<String, String> headers)
      throws Exception {
    var client = HttpClient.newBuilder().version(HttpClient.Version.HTTP_1_1).build();
    var builder =
        java.net.http.HttpRequest.newBuilder(
                URI.create("http://localhost:" + RestAssured.port + "/echo/mateu/v3/sse/_no_route"))
            .header("Accept", "text/event-stream")
            .header("Content-Type", "application/json");
    headers.forEach(builder::header);
    var request =
        builder.POST(java.net.http.HttpRequest.BodyPublishers.ofString(action("liveFeed"))).build();
    ExecutorService executor = Executors.newSingleThreadExecutor();
    try {
      var response =
          executor
              .submit(() -> client.send(request, HttpResponse.BodyHandlers.ofLines()))
              .get(20, TimeUnit.SECONDS);
      if (response.statusCode() != 200) {
        throw new AssertionError("the stream answered " + response.statusCode());
      }
      try (var lines = response.body()) {
        var first = nextData(executor, lines.iterator());
        if (!first.contains("tick")) {
          throw new AssertionError("the first event was not a tick: " + first);
        }
      }
    } finally {
      executor.shutdownNow();
    }
    String answer = "";
    for (int i = 0; i < 100; i++) {
      answer =
          given()
              .contentType(ContentType.JSON)
              .body(action("feedCancelled"))
              .when()
              .post("/echo/mateu/v3/sync/_no_route")
              .then()
              .statusCode(200)
              .extract()
              .asString();
      if (answer.contains("feed-cancelled=true")) {
        return;
      }
      Thread.sleep(200);
    }
    throw new AssertionError("the work went on after its client left: " + answer);
  }

  /** The base path of the YAML mount fixture ({@code specs/ui/yaml-parity.ui.yaml}). */
  public static final String YAML_MOUNT = "/yaml-parity";

  private static final String YAML_MOUNT_TITLE = "YAML parity";

  private static String yamlPageRq(String consumedRoute) {
    return "{\"route\": \"/page\", \"consumedRoute\": \""
        + consumedRoute
        + "\", \"actionId\": \"\", \"componentState\": {}, \"parameters\": {},"
        + " \"appState\": {}}";
  }

  /**
   * The surface of a deployment with no Java {@code @UI} ({@code io.mateu.core.infra.YamlMounts}):
   * a {@code type: UI} mount at {@value #YAML_MOUNT} whose root binds an app shell titled "YAML
   * parity" and whose {@code page} route a definition with the text "YAML parity page". Its SPA
   * shell (and deep links under it), its mobile manifest — JSON even for a request asking for HTML,
   * named after the shell —, and its sync and SSE API, which resolve routes RELATIVE to the mount:
   * a fresh deep link to {@code /page} answers the shell aimed at {@code /yaml-parity/page}, and
   * the content load that follows answers the page.
   */
  public void servesAYamlMount() {
    for (String path : new String[] {YAML_MOUNT, YAML_MOUNT + "/page"}) {
      given()
          .accept("text/html")
          .when()
          .get(path)
          .then()
          .statusCode(200)
          .header("Content-Type", startsWith("text/html"))
          // the pathPrefix is the mount too: with "" the client wrote /page back to the address
          // bar for /yaml-parity/page, and a reload landed in another app (GA review 2, N1)
          .body(
              containsString(
                  "<mateu-ui baseUrl=\"" + YAML_MOUNT + "\" pathPrefix=\"" + YAML_MOUNT + "\""))
          .body(containsString("<title>" + YAML_MOUNT_TITLE + "</title>"));
    }
    // a data fetch under the mount is not a deep link: no index page for it
    var fetched = given().accept("application/json, */*").when().get(YAML_MOUNT + "/page");
    if (fetched.getStatusCode() == 200
        && String.valueOf(fetched.getContentType()).startsWith("text/html")) {
      throw new AssertionError("a data fetch under the YAML mount was answered with the index");
    }
    for (String accept : new String[] {"application/json", "text/html"}) {
      given()
          .accept(accept)
          .when()
          .get(YAML_MOUNT + "/mateu/v3/manifest")
          .then()
          .statusCode(200)
          .header("Content-Type", startsWith("application/json"))
          .header("Cache-Control", equalTo("public, max-age=300"))
          .header("X-Content-Type-Options", equalTo("nosniff"))
          .body(
              equalTo(
                  "{\"name\":\""
                      + YAML_MOUNT_TITLE
                      + "\",\"shortName\":\""
                      + YAML_MOUNT_TITLE
                      + "\",\"wireVersion\":\"3.0\",\"minAppVersion\":\"1.0.0\"}"));
    }
    given()
        .contentType(ContentType.JSON)
        .body(yamlPageRq("_empty"))
        .when()
        .post(YAML_MOUNT + "/mateu/v3/sync/_no_route")
        .then()
        .statusCode(200)
        .header("Content-Type", startsWith("application/json"))
        .body(containsString("\"title\":\"" + YAML_MOUNT_TITLE + "\""))
        .body(containsString("\"homeRoute\":\"" + YAML_MOUNT + "/page\""));
    given()
        .contentType(ContentType.JSON)
        .accept("text/event-stream")
        .body(yamlPageRq(""))
        .when()
        .post(YAML_MOUNT + "/mateu/v3/sse/_no_route")
        .then()
        .statusCode(200)
        .header("Content-Type", startsWith("text/event-stream"))
        .header("X-Accel-Buffering", equalTo("no"))
        .body(startsWith("data:"))
        .body(containsString("YAML parity page"));
    // every JSON spelling, on the mount's API too (Micronaut answered 415 to a +json type)
    for (String path :
        new String[] {
          YAML_MOUNT + "/mateu/v3/sync/_no_route", YAML_MOUNT + "/mateu/v3/sse/_no_route"
        }) {
      for (String contentType : JSON_CONTENT_TYPES) {
        int status;
        try {
          status = postRaw(path, contentType, yamlPageRq(""));
        } catch (Exception e) {
          throw new AssertionError(path + " with Content-Type " + contentType + " failed", e);
        }
        if (status != 200) {
          throw new AssertionError(
              path + " with Content-Type " + contentType + " answered " + status + ", not 200");
        }
      }
    }
  }

  /** The renderer's error reports are accepted under any UI's base URL. */
  public void acceptsClientLogs() {
    given()
        .contentType(ContentType.JSON)
        .body("{\"kind\":\"timeout\",\"message\":\"slow\"}")
        .when()
        .post("/hello/mateu/v3/client-log")
        .then()
        .statusCode(204);
  }

  /**
   * The client-log endpoint is open to anonymous callers, so it is rate-limited per client ({@code
   * io.mateu.core.infra.ClientErrorLog}, {@value
   * io.mateu.core.infra.ClientErrorLog#DEFAULT_MAX_REPORTS_PER_MINUTE} reports a minute by
   * default): past the cap the adapter answers 429 instead of writing the server log at the
   * caller's will. Three full batches (25 reports each) overflow the minute. The limiter's window
   * lives in the server's JVM (the adapters' tests embed it), and it is forgotten before and after
   * so no other contract sees a spent window.
   */
  public void rateLimitsClientLogs() {
    var batch = new StringBuilder("[");
    for (int i = 0; i < 25; i++) {
      batch.append(i == 0 ? "" : ",").append("{\"kind\":\"timeout\",\"message\":\"flood\"}");
    }
    String body = batch.append("]").toString();
    resetClientLogRateLimit();
    try {
      int last = 0;
      for (int i = 0; i < 3; i++) {
        last =
            given()
                .contentType(ContentType.JSON)
                .body(body)
                .when()
                .post("/hello/mateu/v3/client-log")
                .then()
                .extract()
                .statusCode();
      }
      assertThat("the third batch of 25 reports overflows the minute", last, equalTo(429));
    } finally {
      resetClientLogRateLimit();
    }
  }

  private static void resetClientLogRateLimit() {
    try {
      var reset =
          Class.forName("io.mateu.core.infra.ClientErrorLog").getDeclaredMethod("resetRateLimit");
      reset.setAccessible(true);
      reset.invoke(null);
    } catch (ReflectiveOperationException e) {
      throw new AssertionError("cannot reset the client-log rate limit", e);
    }
  }

  /**
   * A document an action parked is served ONCE under any UI's base URL, with a safe {@code
   * Content-Disposition}, {@code no-store} and {@code nosniff} — and even for a navigation that
   * asks for HTML (a new tab), never the index page. {@code token} was parked (in the server's JVM)
   * as {@code Document.attachment("Factura ñ.pdf", "application/pdf", "%PDF-1.4 parity")}.
   */
  public void servesAParkedDocumentOnce(String token) {
    String path = "/hello/mateu/v3/documents/" + token;
    given()
        .accept("text/html")
        .when()
        .get(path)
        .then()
        .statusCode(200)
        .header("Content-Type", startsWith("application/pdf"))
        .header(
            "Content-Disposition",
            equalTo(
                "attachment; filename=\"Factura _.pdf\"; filename*=UTF-8''Factura%20%C3%B1.pdf"))
        .header("Cache-Control", equalTo("no-store"))
        .header("X-Content-Type-Options", equalTo("nosniff"))
        .body(equalTo("%PDF-1.4 parity"));
    given().when().get(path).then().statusCode(404);
    given().when().get("/hello/mateu/v3/documents/unknown-token-0123456789").then().statusCode(404);
  }

  /**
   * A content-versioned path ({@code /version_<n>/…}, cached for a year when found) that does not
   * exist is NOT answered as immutable: a cached 404 would keep the asset missing for a year after
   * it is deployed.
   */
  public void neverCachesAMissingVersionedAsset() {
    var response = given().when().get("/version_999/missing.js");
    if (response.getStatusCode() == 200) {
      throw new AssertionError("a missing versioned asset answered 200");
    }
    var cacheControl = String.valueOf(response.getHeader("Cache-Control"));
    if (cacheControl.contains("immutable")) {
      throw new AssertionError("a missing versioned asset was cached: " + cacheControl);
    }
  }

  /**
   * A renderer asset is served from the classpath {@code static/} folder the renderer jars carry it
   * in (once — no second copy under {@code META-INF/resources}), as JavaScript (a module script
   * with another type does not run) and with the revalidate policy.
   */
  public void servesARendererAssetFromTheClasspathStaticFolder(String assetPath) {
    given()
        .when()
        .get(assetPath)
        .then()
        .statusCode(200)
        .header("Content-Type", containsString("javascript"))
        .header("Cache-Control", containsString("no-cache"));
  }

  /**
   * An unchanged fixed-name asset costs a 304 with no body when the browser revalidates it with the
   * validator it was given (an {@code ETag}, else {@code Last-Modified}), and the 304 keeps the
   * revalidate policy.
   */
  public void answersARevalidationOfAnUnchangedAssetWith304(String assetPath) {
    var first = given().when().get(assetPath);
    first.then().statusCode(200);
    var etag = first.getHeader("ETag");
    var lastModified = first.getHeader("Last-Modified");
    var revalidation = given();
    if (etag != null) {
      revalidation.header("If-None-Match", etag);
    } else if (lastModified != null) {
      revalidation.header("If-Modified-Since", lastModified);
    } else {
      throw new AssertionError(assetPath + " was served with no validator to revalidate it with");
    }
    revalidation
        .when()
        .get(assetPath)
        .then()
        .statusCode(304)
        .header("Cache-Control", containsString("no-cache"));
  }

  /**
   * With {@code mateu.cors.allowed-origins=}{@value #ALLOWED_ORIGIN}: the grant covers Mateu's API
   * ({@code /mateu/**}) only — an asset or a UI's index page fetched from that origin carries no
   * {@code Access-Control-Allow-Origin}.
   */
  public void grantsNoCrossOriginAccessOutsideTheMateuApi(String assetPath) {
    for (String path : new String[] {assetPath, "/hello"}) {
      given()
          .header("Origin", ALLOWED_ORIGIN)
          .accept("text/html, */*")
          .when()
          .get(path)
          .then()
          .header("Access-Control-Allow-Origin", nullValue());
    }
  }

  /** With {@code mateu.client-log.enabled=false} the renderer's reports are not accepted (404). */
  public void refusesClientLogsWhenDisabled() {
    given()
        .contentType(ContentType.JSON)
        .body("{\"kind\":\"timeout\",\"message\":\"slow\"}")
        .when()
        .post("/hello/mateu/v3/client-log")
        .then()
        .statusCode(404);
  }

  /**
   * With {@code mateu.static-assets.caching=false} Mateu sets no cache policy of its own on a
   * fixed-name asset (whatever the framework or a security filter adds is left alone).
   */
  public void setsNoCachePolicyWhenCachingIsOff(String assetPath) {
    given()
        .when()
        .get(assetPath)
        .then()
        .statusCode(200)
        .header("Cache-Control", not(equalTo("no-cache")));
  }

  /**
   * A text asset (≥ 1 KB) is answered gzipped to a browser that accepts it — the bytes decompress
   * to exactly what a client without gzip gets — with {@code Vary: Accept-Encoding} on both, and a
   * revalidation of the gzip variant with its own validator is a 304. Before 2026-11 every adapter
   * served the renderer bundles uncompressed (2.6 MB instead of 0.65 MB on the first load).
   */
  public void servesTextAssetsGzipped(String largeAssetPath) throws Exception {
    var client = HttpClient.newHttpClient();
    var uri = URI.create("http://localhost:" + RestAssured.port + largeAssetPath);
    var identity =
        client.send(
            java.net.http.HttpRequest.newBuilder(uri).GET().build(),
            HttpResponse.BodyHandlers.ofByteArray());
    if (identity.statusCode() != 200) {
      throw new AssertionError(largeAssetPath + " answered " + identity.statusCode());
    }
    if (identity.headers().firstValue("Content-Encoding").isPresent()) {
      throw new AssertionError("compressed for a client that did not accept it");
    }
    assertThat(identity.headers().firstValue("Vary").orElse(""), containsString("Accept-Encoding"));
    var gzipped =
        client.send(
            java.net.http.HttpRequest.newBuilder(uri)
                .header("Accept-Encoding", "gzip, deflate, br")
                .GET()
                .build(),
            HttpResponse.BodyHandlers.ofByteArray());
    assertThat(gzipped.statusCode(), equalTo(200));
    assertThat(gzipped.headers().firstValue("Content-Encoding").orElse(""), equalTo("gzip"));
    assertThat(gzipped.headers().firstValue("Vary").orElse(""), containsString("Accept-Encoding"));
    assertThat(
        gzipped.headers().firstValue("Content-Type").orElse(""), containsString("javascript"));
    byte[] inflated;
    try (var in =
        new java.util.zip.GZIPInputStream(new java.io.ByteArrayInputStream(gzipped.body()))) {
      inflated = in.readAllBytes();
    }
    if (!java.util.Arrays.equals(inflated, identity.body())) {
      throw new AssertionError("the gzip bytes do not inflate to the asset");
    }
    if (gzipped.body().length >= identity.body().length) {
      throw new AssertionError("gzip did not make the asset smaller");
    }
    var etag = gzipped.headers().firstValue("ETag");
    if (etag.isPresent()) {
      var revalidation =
          client.send(
              java.net.http.HttpRequest.newBuilder(uri)
                  .header("Accept-Encoding", "gzip")
                  .header("If-None-Match", etag.get())
                  .GET()
                  .build(),
              HttpResponse.BodyHandlers.ofByteArray());
      assertThat(revalidation.statusCode(), equalTo(304));
    }
  }

  /**
   * The marker of a renderer jar's deployable page ({@code io.mateu.core.infra.DeployablePage}).
   */
  public static final String DEPLOYABLE_PAGE_MARKER = "<meta name=\"mateu-backend\"";

  /**
   * A renderer jar ships {@code static/index.html}, the page made for a CDN or a static host (no
   * backend fills it; it names its backend in {@code <meta name="mateu-backend">}). A backend never
   * serves it: not at {@code /index.html}, and not at {@code /} when no UI sits at the root (the
   * fixtures have none) — a framework's welcome page or a static mapping of {@code static/} would
   * otherwise answer it, booting a UI aimed at nothing. The test classpath carries such a page
   * (each adapter's {@code src/test/resources/static/index.html}), so this cannot pass vacuously.
   */
  public void neverServesTheRenderersDeployablePage() throws Exception {
    try (var in =
        Thread.currentThread().getContextClassLoader().getResourceAsStream("static/index.html")) {
      if (in == null
          || !new String(in.readAllBytes(), java.nio.charset.StandardCharsets.UTF_8)
              .contains(DEPLOYABLE_PAGE_MARKER)) {
        throw new AssertionError(
            "the test classpath must carry a deployable static/index.html for this check");
      }
    }
    for (String path : new String[] {"/index.html", "/"}) {
      for (String accept : new String[] {"text/html", "*/*"}) {
        var body = given().accept(accept).when().get(path).then().extract().body().asString();
        assertThat(
            "GET " + path + " (Accept: " + accept + ") answered the deployable page",
            body,
            not(containsString(DEPLOYABLE_PAGE_MARKER)));
      }
    }
  }

  /** Mateu's fixed-name assets are revalidated ({@code no-cache}). */
  public void revalidatesFixedNameAssets(String assetPath) {
    given()
        .when()
        .get(assetPath)
        .then()
        .statusCode(200)
        .header("Cache-Control", containsString("no-cache"));
  }
}
