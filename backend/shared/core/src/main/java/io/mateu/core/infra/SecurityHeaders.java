package io.mateu.core.infra;

import java.util.LinkedHashMap;
import java.util.Map;
import java.util.function.Function;

/**
 * The browser security headers every Mateu backend sends ({@code mateu.security-headers.*}): one
 * policy, so that the Spring MVC, WebFlux, Micronaut, Quarkus and Helidon adapters (and the
 * TypeScript, Python and .NET ports) answer alike.
 *
 * <p>The default {@code Content-Security-Policy} is a baseline that breaks no Mateu feature ({@link
 * #BASELINE_CSP}: no plugins, no foreign {@code <base>}, forms post to the app, framed only by it).
 * {@code mateu.security-headers.strict-csp=true} sends the strict policy Mateu's renderers are
 * built for — scripts and connections to the app only, no {@code eval}, inline styles allowed — and
 * a UI that loads more (a federated remote, a REST source in direct mode, an identity provider's
 * adapter, the Redwood renderer's CDN, offline SQLite's WebAssembly) adds the origins with {@code
 * mateu.security-headers.script-src}, {@code .connect-src}, {@code .style-src}, {@code .font-src},
 * {@code .img-src}, {@code .frame-src}; or the whole policy is replaced. A header the application
 * sets itself wins: adapters only add what the response does not carry.
 *
 * <pre>
 * mateu.security-headers.enabled=true                 # false: none of them
 * mateu.security-headers.strict-csp=false             # true: the strict policy (+ the sources below)
 * mateu.security-headers.script-src=https://kc.example.com 'wasm-unsafe-eval'
 * mateu.security-headers.connect-src=https://api.example.com
 * mateu.security-headers.content-security-policy=...  # replaces the whole policy; blank: no CSP
 * mateu.security-headers.csp-report-only=false        # true: Content-Security-Policy-Report-Only
 * mateu.security-headers.frame-ancestors='self'
 * mateu.security-headers.permissions-policy=...       # blank: not sent (likewise every one below)
 * mateu.security-headers.referrer-policy=strict-origin-when-cross-origin
 * mateu.security-headers.cross-origin-opener-policy=same-origin-allow-popups
 * mateu.security-headers.cross-origin-resource-policy=      # not sent by default (federated assets)
 * mateu.security-headers.frame-options=             # not sent by default (CSP frame-ancestors)
 * </pre>
 */
public final class SecurityHeaders {

  public static final String PREFIX = "mateu.security-headers.";
  public static final String ENABLED_PROPERTY = PREFIX + "enabled";

  /** The properties an adapter may read. */
  public static final String[] PROPERTIES = {
    ENABLED_PROPERTY,
    PREFIX + "strict-csp",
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

  /**
   * The camera ({@code @PhotoCapture}), the microphone (voice input) and location stay usable by
   * the app itself; embedded third parties get none, and nobody gets payment, USB or motion
   * sensors.
   */
  public static final String DEFAULT_PERMISSIONS_POLICY =
      "camera=(self), microphone=(self), geolocation=(self), payment=(), usb=(), magnetometer=(),"
          + " gyroscope=(), accelerometer=()";

  /** The default policy: restricts nothing a Mateu feature loads. */
  public static final String BASELINE_CSP =
      "object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors {frame-ancestors}";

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
  public static SecurityHeaders of(Function<String, String> config) {
    if ("false".equalsIgnoreCase(trim(config.apply(ENABLED_PROPERTY)))) {
      return new SecurityHeaders(Map.of());
    }
    var h = new LinkedHashMap<String, String>();
    String csp = config.apply(PREFIX + "content-security-policy");
    if (csp == null) {
      csp =
          "true".equalsIgnoreCase(trim(config.apply(PREFIX + "strict-csp")))
              ? strictCsp(config)
              : BASELINE_CSP.replace("{frame-ancestors}", frameAncestors(config));
    }
    boolean reportOnly = "true".equalsIgnoreCase(trim(config.apply(PREFIX + "csp-report-only")));
    put(h, reportOnly ? "Content-Security-Policy-Report-Only" : "Content-Security-Policy", csp);
    put(h, "Permissions-Policy", or(config, "permissions-policy", DEFAULT_PERMISSIONS_POLICY));
    put(h, "Referrer-Policy", or(config, "referrer-policy", "strict-origin-when-cross-origin"));
    put(h, "X-Content-Type-Options", or(config, "content-type-options", "nosniff"));
    put(
        h,
        "Cross-Origin-Opener-Policy",
        or(config, "cross-origin-opener-policy", "same-origin-allow-popups"));
    put(h, "Cross-Origin-Resource-Policy", or(config, "cross-origin-resource-policy", ""));
    // not sent by default: CSP frame-ancestors covers framing, and a document a cross-origin
    // renderer prints through an iframe replaces the CSP (sandbox) but would keep this
    put(h, "X-Frame-Options", or(config, "frame-options", ""));
    return new SecurityHeaders(h);
  }

  private static String frameAncestors(Function<String, String> config) {
    String frameAncestors = or(config, "frame-ancestors", "'self'");
    return frameAncestors.isBlank() ? "'none'" : frameAncestors.trim();
  }

  private static String strictCsp(Function<String, String> config) {
    String frameSrc = extra(config, "frame-src");
    return "default-src 'self'; script-src 'self'"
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
        + frameAncestors(config);
  }

  private static String extra(Function<String, String> config, String name) {
    String v = trim(config.apply(PREFIX + name));
    return v == null || v.isEmpty() ? "" : " " + v.replace(',', ' ').replaceAll("\\s+", " ");
  }

  private static String or(Function<String, String> config, String name, String fallback) {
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
