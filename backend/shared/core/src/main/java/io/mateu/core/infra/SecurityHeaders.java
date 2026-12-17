package io.mateu.core.infra;

import java.util.LinkedHashMap;
import java.util.Map;

/**
 * The browser security headers every Mateu backend sends ({@code mateu.security-headers.*}): one
 * policy, so that the Spring MVC, WebFlux, Micronaut, Quarkus and Helidon adapters answer alike.
 *
 * <p>The default {@code Content-Security-Policy} is the one Mateu's renderers are built for: no
 * inline or {@code eval}'d script (Mateu's expressions run in its own evaluator), inline styles
 * allowed (the web components set them), images from anywhere over https or as data/blob URIs,
 * {@code frame-ancestors 'self'}. A UI that loads more — a REST source in direct mode, an identity
 * provider's adapter, the Redwood renderer's CDN, offline SQLite's WebAssembly — adds the origins
 * with {@code mateu.security-headers.script-src}, {@code .connect-src}, {@code .style-src}, {@code
 * .font-src}, {@code .frame-src}, or replaces the whole policy. A header the application sets
 * itself wins: adapters only add what the response does not carry.
 *
 * <pre>
 * mateu.security-headers.enabled=true                 # false: none of them
 * mateu.security-headers.content-security-policy=...  # replaces the whole policy; blank: no CSP
 * mateu.security-headers.csp-report-only=false        # true: Content-Security-Policy-Report-Only
 * mateu.security-headers.script-src=https://kc.example.com 'wasm-unsafe-eval'
 * mateu.security-headers.connect-src=https://api.example.com
 * mateu.security-headers.frame-ancestors='self'
 * mateu.security-headers.permissions-policy=...       # blank: not sent (likewise every one below)
 * mateu.security-headers.referrer-policy=strict-origin-when-cross-origin
 * mateu.security-headers.cross-origin-opener-policy=same-origin
 * mateu.security-headers.cross-origin-resource-policy=same-site
 * mateu.security-headers.frame-options=SAMEORIGIN
 * </pre>
 */
public final class SecurityHeaders {

  public static final String PREFIX = "mateu.security-headers.";
  public static final String ENABLED_PROPERTY = PREFIX + "enabled";

  /**
   * The properties an adapter reads, in the order {@link #of(java.util.function.Function)} asks.
   */
  public static final String[] PROPERTIES = {
    ENABLED_PROPERTY,
    PREFIX + "content-security-policy",
    PREFIX + "csp-report-only",
    PREFIX + "script-src",
    PREFIX + "style-src",
    PREFIX + "connect-src",
    PREFIX + "font-src",
    PREFIX + "img-src",
    PREFIX + "frame-src",
    PREFIX + "frame-ancestors",
    PREFIX + "permissions-policy",
    PREFIX + "referrer-policy",
    PREFIX + "content-type-options",
    PREFIX + "cross-origin-opener-policy",
    PREFIX + "cross-origin-resource-policy",
    PREFIX + "frame-options"
  };

  public static final String DEFAULT_PERMISSIONS_POLICY =
      "camera=(), microphone=(), geolocation=(), payment=(), usb=(), magnetometer=(), gyroscope=(),"
          + " accelerometer=()";

  private static final SecurityHeaders DEFAULTS = of(name -> null);

  private final Map<String, String> headers;

  private SecurityHeaders(Map<String, String> headers) {
    this.headers = java.util.Collections.unmodifiableMap(new LinkedHashMap<>(headers));
  }

  /**
   * The defaults, as a server with no {@code mateu.security-headers.*} configuration sends them.
   */
  public static SecurityHeaders defaults() {
    return DEFAULTS;
  }

  /**
   * The policy from configuration: {@code config} answers a property name with its value, or {@code
   * null} when it is not set. A property set to an empty value leaves its header out.
   */
  public static SecurityHeaders of(java.util.function.Function<String, String> config) {
    if ("false".equalsIgnoreCase(trim(config.apply(ENABLED_PROPERTY)))) {
      return new SecurityHeaders(Map.of());
    }
    var h = new LinkedHashMap<String, String>();
    String csp = config.apply(PREFIX + "content-security-policy");
    if (csp == null) {
      csp = defaultCsp(config);
    }
    boolean reportOnly = "true".equalsIgnoreCase(trim(config.apply(PREFIX + "csp-report-only")));
    put(h, reportOnly ? "Content-Security-Policy-Report-Only" : "Content-Security-Policy", csp);
    put(h, "Permissions-Policy", or(config, "permissions-policy", DEFAULT_PERMISSIONS_POLICY));
    put(h, "Referrer-Policy", or(config, "referrer-policy", "strict-origin-when-cross-origin"));
    put(h, "X-Content-Type-Options", or(config, "content-type-options", "nosniff"));
    put(h, "Cross-Origin-Opener-Policy", or(config, "cross-origin-opener-policy", "same-origin"));
    put(h, "Cross-Origin-Resource-Policy", or(config, "cross-origin-resource-policy", "same-site"));
    put(h, "X-Frame-Options", or(config, "frame-options", "SAMEORIGIN"));
    return new SecurityHeaders(h);
  }

  private static String defaultCsp(java.util.function.Function<String, String> config) {
    String frameAncestors = or(config, "frame-ancestors", "'self'");
    String frameSrc = extra(config, "frame-src");
    return "default-src 'self'; "
        + "script-src 'self'"
        + extra(config, "script-src")
        + "; style-src 'self' 'unsafe-inline'"
        + extra(config, "style-src")
        + "; img-src 'self' data: blob: https:"
        + extra(config, "img-src")
        + "; font-src 'self' data:"
        + extra(config, "font-src")
        + "; connect-src 'self'"
        + extra(config, "connect-src")
        + (frameSrc.isEmpty() ? "" : "; frame-src 'self'" + frameSrc)
        + "; worker-src 'self' blob:; manifest-src 'self'; object-src 'none'; base-uri 'self';"
        + " form-action 'self'; frame-ancestors "
        + (frameAncestors.isBlank() ? "'none'" : frameAncestors.trim());
  }

  private static String extra(java.util.function.Function<String, String> config, String name) {
    String v = trim(config.apply(PREFIX + name));
    return v == null || v.isEmpty() ? "" : " " + v.replace(',', ' ').replaceAll("\\s+", " ");
  }

  private static String or(
      java.util.function.Function<String, String> config, String name, String fallback) {
    String v = config.apply(PREFIX + name);
    return v == null ? fallback : v;
  }

  private static void put(Map<String, String> h, String name, String value) {
    if (value != null && !value.isBlank()) {
      h.put(name, value.trim());
    }
  }

  private static String trim(String s) {
    return s == null ? null : s.trim();
  }

  /** Header name → value, in a stable order; empty when the headers are turned off. */
  public Map<String, String> headers() {
    return headers;
  }
}
