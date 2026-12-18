package io.mateu.core.infra.security;

import java.util.Locale;

/**
 * Which requests a framework's CSRF protection can leave to Mateu: a JSON call to one of Mateu's
 * own endpoints ({@code <baseUrl>/mateu/v3/**}, {@code /mateu/mcp}, {@code /mateu/dev/**}).
 *
 * <p>Why that is safe: a cross-site forgery is a request the attacker's page makes the browser send
 * WITHOUT a CORS preflight, and the only bodies such a request can carry are {@code
 * application/x-www-form-urlencoded}, {@code multipart/form-data} and {@code text/plain}. A request
 * declaring {@code Content-Type: application/json} is not CORS-simple: the browser asks first, and
 * Mateu's CORS is off unless the application lists the origins ({@code mateu.cors.allowed-origins})
 * — so the forged request is never sent. A form-encoded or text/plain request to the same path is
 * NOT exempt: the framework's CSRF check still applies to it, and every adapter refuses it anyway
 * with 415 ({@link JsonBodyGuard}) — which is what makes the argument hold where no CSRF check runs
 * at all (Quarkus, Micronaut, Helidon MP).
 *
 * <p>Without this the documented setup ("add your framework's security module") answered every
 * Mateu POST with 403 under Spring Security's default CSRF protection.
 */
public final class CsrfExemption {

  /** The property that turns the adapters' automatic exemption off (on unless set to false). */
  public static final String ENABLED_PROPERTY = "mateu.security.csrf-exemption.enabled";

  private CsrfExemption() {}

  /**
   * Whether a request to {@code path} with {@code contentType} may skip the framework's CSRF check:
   * a Mateu JSON call, or a call to the development endpoints ({@code /mateu/dev/**}, served only
   * with {@code mateu.dev=true}: a forged one can at most reload a developer's page).
   */
  public static boolean isMateuJsonCall(String path, String contentType) {
    return isMateuEndpoint(path) && (isJson(contentType) || isDevEndpoint(path));
  }

  /**
   * Whether a request is an upload to Mateu's root {@code /mateu/v3/upload} carrying its ticket
   * header: the file is the body, so it is not JSON, but the custom header cannot be sent
   * cross-site without a CORS preflight, and the endpoint refuses a request without a valid ticket
   * bound to the caller.
   */
  public static boolean isMateuUpload(String path, String ticketHeader) {
    if (path == null || ticketHeader == null || ticketHeader.isBlank()) {
      return false;
    }
    int query = path.indexOf('?');
    var raw = query >= 0 ? path.substring(0, query) : path;
    return raw.equals("/mateu/v3/upload") && JsonBodyGuard.canonicalPath(raw).equals(raw);
  }

  /**
   * Whether a request is a {@code bff} refresh or logout ({@code <base>/mateu/auth/bff/refresh|
   * logout}) carrying {@code X-Mateu-Bff: 1}: the header cannot be sent cross-site without a CORS
   * preflight, the handle cookie is {@code SameSite=Strict}, and the endpoint checks the Origin
   * itself ({@code BffAuthEndpoint}).
   */
  public static boolean isBffCall(String path, String bffHeader) {
    if (path == null || !"1".equals(bffHeader)) {
      return false;
    }
    int query = path.indexOf('?');
    var raw = query >= 0 ? path.substring(0, query) : path;
    if (!JsonBodyGuard.canonicalPath(raw).equals(raw)) {
      return false;
    }
    return raw.endsWith("/mateu/auth/bff/refresh") || raw.endsWith("/mateu/auth/bff/logout");
  }

  private static boolean isDevEndpoint(String path) {
    return path.contains("/mateu/dev/")
        && JsonBodyGuard.canonicalPath(path).contains("/mateu/dev/");
  }

  /**
   * {@code …/mateu/v3/…}, {@code …/mateu/mcp} or {@code …/mateu/dev/…}, under any base URL — in the
   * raw path AND in its {@link JsonBodyGuard#canonicalPath canonical form}: an exemption is only
   * granted when both spellings agree, so a {@code /mateu/v3/../../admin} that the framework
   * resolves to an application endpoint is never exempted (the guard, conversely, uses either).
   */
  public static boolean isMateuEndpoint(String path) {
    if (path == null) {
      return false;
    }
    int query = path.indexOf('?');
    var raw = query >= 0 ? path.substring(0, query) : path;
    return mentionsAMateuEndpoint(raw) && mentionsAMateuEndpoint(JsonBodyGuard.canonicalPath(raw));
  }

  private static boolean mentionsAMateuEndpoint(String path) {
    return path.contains("/mateu/v3/")
        || path.endsWith("/mateu/mcp")
        || path.contains("/mateu/dev/");
  }

  /** {@code application/json} or any {@code application/*+json}, parameters ignored. */
  public static boolean isJson(String contentType) {
    if (contentType == null) {
      return false;
    }
    var base = contentType.toLowerCase(Locale.ROOT);
    int semi = base.indexOf(';');
    if (semi >= 0) {
      base = base.substring(0, semi);
    }
    base = base.trim();
    return base.equals("application/json")
        || (base.startsWith("application/") && base.endsWith("+json"));
  }
}
