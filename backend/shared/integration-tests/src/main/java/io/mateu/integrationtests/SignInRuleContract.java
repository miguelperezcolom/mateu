package io.mateu.integrationtests;

import java.io.IOException;
import java.net.Socket;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * What the recipe of the sign-in guide ({@code deploy/sign-in.mdx}) must do on every adapter:
 * nobody opens a page or runs an action without signing in, under any mount and however the address
 * is written, and what a browser loads before signing in stays open. Each adapter runs it on a
 * server configured with the recipe as the guide prints it, so the guide cannot say something that
 * does not work.
 */
public final class SignInRuleContract {

  private static final String GUIDE = "doc/src/content/docs/deploy/sign-in.mdx";
  private static final String CALL =
      """
      {"route": "/", "actionId": "", "componentState": {}, "parameters": {}, "appState": {}}
      """;

  private final int port;

  public SignInRuleContract(int port) {
    this.port = port;
  }

  /** {@code signedIn}: the headers of a request the test application takes as signed in. */
  public void onlySignedInCallersOpenOrRunAnything(
      Map<String, String> signedIn, List<String> mounts) {
    onlySignedInCallersOpenOrRunAnything(signedIn, mounts, mounts);
  }

  /** {@code pages}: the mounts whose own address answers a page in the test application. */
  public void onlySignedInCallersOpenOrRunAnything(
      Map<String, String> signedIn, List<String> mounts, List<String> pages) {
    for (var mount : mounts) {
      for (var call : List.of("/mateu/v3/sync/_no_route", "/mateu/v3/sse/_no_route")) {
        expect(mount + call, 401, send("POST", mount + call, Map.of()));
        var answer = send("POST", mount + call, signedIn);
        expect(mount + call + " signed in", 200, answer);
        if (!answer.contains("fragments")) {
          throw new AssertionError(mount + call + " signed in answers no page: " + brief(answer));
        }
      }
      for (var address : spellings(mount)) {
        var answer = send("POST", address, Map.of());
        if (status(answer) < 400 || answer.contains("fragments")) {
          throw new AssertionError("without signing in, " + address + " answers " + brief(answer));
        }
      }
      expect(mount, pages.contains(mount) ? 200 : 404, send("GET", mount, Map.of()));
      for (var file : List.of("/mateu/v3/manifest", "/mateu/v3/pwa/register.js")) {
        expect(mount + file, 200, send("GET", mount + file, Map.of()));
      }
    }
    // the application's own: PUT, PATCH and DELETE /own/thing, which every test application has
    for (var method : List.of("PUT", "PATCH", "DELETE")) {
      asksForASignIn(method, "/own/thing");
      expect(method + " signed in", 200, send(method, "/own/thing", signedIn));
    }
    // Mateu's to answer: it is how a bff session is renewed, by somebody who is not signed in yet
    if (status(send("POST", "/mateu/auth/bff/refresh", Map.of())) == 401) {
      throw new AssertionError("/mateu/auth/bff/refresh asks for a sign-in");
    }
  }

  /** Refused without signing in: 401, or 403 where a CSRF check comes first. */
  public void asksForASignIn(String method, String... addresses) {
    for (var address : addresses) {
      var answer = send(method, address, Map.of());
      if (status(answer) != 401 && status(answer) != 403) {
        throw new AssertionError(
            "without signing in, " + method + " " + address + " answers " + brief(answer));
      }
    }
  }

  private static List<String> spellings(String mount) {
    var out = new ArrayList<String>();
    for (var path :
        List.of(
            "/mateu/v3/sync",
            "/mateu/v3/sync/_no_route/",
            "/mateu/v3/sync/mateu/v3/manifest",
            "/mateu/v3/sync/mateu/v3/pwa/register.js",
            "/mateu/v3/sync/mateu/auth/bff/refresh",
            "/mateu/%763/sync/_no_route",
            "/m%61teu/v3/sync/_no_route",
            "/mateu//v3/sync/_no_route",
            "/mateu;x=1/v3/sync/_no_route",
            "/x/../mateu/v3/sync/_no_route",
            "/mateu/v3/pwa/../sync/_no_route",
            "/MATEU/v3/sync/_no_route")) {
      out.add(mount + path);
    }
    out.add("/" + mount + "/mateu/v3/sync/_no_route");
    for (var up : List.of("../../..", "%2e%2e/%2e%2e/%2e%2e", "..%2f..%2f..")) {
      out.add("/mateu/auth/bff/" + up + mount + "/mateu/v3/sync/_no_route");
    }
    return out;
  }

  /** As it is written: an HTTP client would tidy the address up before sending it. */
  private String send(String method, String address, Map<String, String> headers) {
    var body = method.equals("POST") ? CALL.getBytes(StandardCharsets.UTF_8) : new byte[0];
    var head =
        new StringBuilder(method + " " + address + " HTTP/1.1\r\nHost: localhost:" + port + "\r\n")
            .append("Connection: close\r\nAccept: application/json, text/event-stream, */*\r\n");
    headers.forEach((name, value) -> head.append(name + ": " + value + "\r\n"));
    if (method.equals("POST")) {
      head.append("Content-Type: application/json\r\nContent-Length: " + body.length + "\r\n");
    }
    try (var socket = new Socket("localhost", port)) {
      socket.setSoTimeout(30_000);
      socket
          .getOutputStream()
          .write(head.append("\r\n").toString().getBytes(StandardCharsets.UTF_8));
      socket.getOutputStream().write(body);
      socket.getOutputStream().flush();
      return new String(socket.getInputStream().readAllBytes(), StandardCharsets.UTF_8);
    } catch (IOException refused) {
      return "HTTP/1.1 400 the server closed the connection: " + refused;
    }
  }

  private static int status(String answer) {
    return Integer.parseInt(answer.substring(9, 12));
  }

  private static void expect(String what, int status, String answer) {
    if (status(answer) != status) {
      throw new AssertionError(what + ": expected " + status + ", was " + brief(answer));
    }
  }

  private static String brief(String answer) {
    return answer.substring(0, Math.min(300, answer.length()));
  }

  /** The recipe of the guide whose fence is {@code ```<language> title="<title>"}. */
  public static String recipe(String title) {
    try {
      var at = Path.of("").toAbsolutePath();
      while (at != null && !Files.exists(at.resolve(GUIDE))) {
        at = at.getParent();
      }
      var guide = Files.readString(at.resolve(GUIDE));
      var from = guide.indexOf("title=\"" + title + "\"");
      if (from < 0) {
        throw new AssertionError(GUIDE + " has no recipe titled " + title);
      }
      var start = guide.indexOf('\n', from) + 1;
      return guide.substring(start, guide.indexOf("```", start));
    } catch (IOException unreadable) {
      throw new java.io.UncheckedIOException(unreadable);
    }
  }

  /**
   * The source of {@code type}, a class of the running module's tests, is what the guide prints.
   */
  public static void isTheGuides(Class<?> type, String title) {
    try {
      var source =
          Files.readString(Path.of("src/test/java", type.getName().replace('.', '/') + ".java"));
      if (!squeezed(source).contains(squeezed(recipe(title)))) {
        throw new AssertionError(type.getName() + " is not what " + GUIDE + " prints as " + title);
      }
    } catch (IOException unreadable) {
      throw new java.io.UncheckedIOException(unreadable);
    }
  }

  private static String squeezed(String text) {
    return text.replaceAll("\\s+", "");
  }

  /** The same as properties. */
  public static Map<String, String> recipeProperties(String title) {
    var out = new LinkedHashMap<String, String>();
    recipe(title)
        .lines()
        .filter(line -> !line.isBlank() && !line.startsWith("#"))
        .forEach(
            line ->
                out.put(
                    line.substring(0, line.indexOf('=')), line.substring(line.indexOf('=') + 1)));
    return out;
  }
}
