package io.mateu.core.infra;

import io.mateu.core.infra.observability.Observability;
import io.mateu.core.infra.observability.RumIngest;
import java.nio.charset.StandardCharsets;
import java.util.Locale;
import java.util.concurrent.ConcurrentHashMap;
import java.util.function.LongSupplier;
import lombok.extern.slf4j.Slf4j;

/**
 * Real User Monitoring — the single source for every adapter that exposes {@code POST
 * <baseUrl>/mateu/v3/client-metrics} and stamps {@value #HEADER} (design: {@code design/rum.md}).
 *
 * <p>OFF unless {@value #ENABLED_PROPERTY}{@code =true}. When off: no header (the renderers install
 * nothing) and the endpoint answers 404 (a renderer reads it as "stop for this page"). When on,
 * every Mateu answer carries {@code X-Mateu-Rum: sample=<rate>;traces=<0|1>}; the browser decides
 * once per tab whether it reports, and posts batches of Web Vitals, action timings and long tasks,
 * which {@link RumIngest} turns into OpenTelemetry histograms (and {@code mateu.rum} spans) through
 * the app's own OpenTelemetry — no SDK, no exporter shipped.
 *
 * <p>A sibling of {@link ClientErrorLog}, not part of it: different default (off vs on), a closed
 * schema with no free text, a different sink. Same place in the security chain, same sender, same
 * per-client rate limiting (the endpoint is open to anonymous callers).
 */
@Slf4j
public final class ClientMetrics {

  public static final String ENABLED_PROPERTY = "mateu.rum.enabled";
  public static final String SAMPLE_RATE_PROPERTY = "mateu.rum.sample-rate";
  public static final String TRACE_PROPAGATION_PROPERTY = "mateu.rum.trace-propagation";
  public static final String SPANS_PROPERTY = "mateu.rum.spans";
  public static final String MAX_MEASUREMENTS_PER_MINUTE_PROPERTY =
      "mateu.rum.max-measurements-per-minute";
  public static final String MAX_SERIES_PROPERTY = "mateu.rum.max-series";

  public static final double DEFAULT_SAMPLE_RATE = 0.1;
  public static final int DEFAULT_MAX_MEASUREMENTS_PER_MINUTE = 600;
  public static final int DEFAULT_MAX_SERIES = 500;

  /** Every UI's base URL followed by this is the endpoint. */
  public static final String PATH_SUFFIX = "/mateu/v3/client-metrics";

  /** The response header that tells a renderer RUM is on, and how. */
  public static final String HEADER = "X-Mateu-Rum";

  public static final int MAX_BODY_BYTES = 16 * 1024;

  public static final int NO_CONTENT = 204;
  public static final int BAD_REQUEST = 400;
  public static final int NOT_FOUND = 404;
  public static final int PAYLOAD_TOO_LARGE = 413;
  public static final int TOO_MANY_REQUESTS = 429;

  static final int MAX_TRACKED_CLIENTS = 10_000;

  private static final ConcurrentHashMap<String, int[]> WINDOW = new ConcurrentHashMap<>();
  private static volatile long windowStartedAt = 0;

  /** The clock (a test moves it). */
  static LongSupplier clock = System::currentTimeMillis;

  private static volatile RumIngest.SeriesGuard series;
  private static volatile int seriesCap = -1;

  private ClientMetrics() {}

  /** Whether RUM is on ({@value #ENABLED_PROPERTY}, off by default). */
  public static boolean enabled() {
    return MateuSettings.isTrue(ENABLED_PROPERTY);
  }

  /** Whether {@code path} (the request URI, without query) is a client-metrics endpoint. */
  public static boolean isEndpoint(String path) {
    return path != null && path.endsWith(PATH_SUFFIX);
  }

  /** Whether a declared Content-Length already exceeds the limit (-1 = unknown). */
  public static boolean tooLarge(long contentLength) {
    return contentLength > MAX_BODY_BYTES;
  }

  /** The value of {@value #HEADER} for the answers of a Mateu path, or null when RUM is off. */
  public static String header() {
    if (!enabled()) {
      return null;
    }
    return "sample="
        + format(sampleRate())
        + ";traces="
        + (flag(TRACE_PROPAGATION_PROPERTY) ? 1 : 0);
  }

  /** The sample rate, clamped to [0, 1]; an unreadable value is the default. */
  public static double sampleRate() {
    var configured = MateuSettings.get(SAMPLE_RATE_PROPERTY);
    if (configured != null && !configured.isBlank()) {
      try {
        var rate = Double.parseDouble(configured.trim());
        if (Double.isFinite(rate)) {
          return Math.max(0, Math.min(1, rate));
        }
      } catch (NumberFormatException ignored) {
        // the default
      }
    }
    return DEFAULT_SAMPLE_RATE;
  }

  static String format(double rate) {
    var text = String.format(Locale.ROOT, "%.4f", rate);
    text = text.replaceAll("0+$", "");
    return text.endsWith(".") ? text.substring(0, text.length() - 1) : text;
  }

  /** A boolean setting that is TRUE unless set to false. */
  private static boolean flag(String key) {
    var value = MateuSettings.get(key);
    return value == null || !"false".equalsIgnoreCase(value.trim());
  }

  /**
   * Records the measurements in {@code body} and answers the status to send back: 404 when RUM is
   * off, 413 above {@value #MAX_BODY_BYTES} bytes, 400 for a body that is not a report, 429 when
   * the client's minute is spent (the events past it are dropped), else 204. {@code user} (the
   * principal's name) and {@code client} (the remote address) are only the rate-limit key: neither
   * reaches a metric or a span.
   */
  public static int handle(byte[] body, String user, String client) {
    if (!enabled()) {
      return NOT_FOUND;
    }
    if (body == null || body.length == 0) {
      return BAD_REQUEST;
    }
    if (body.length > MAX_BODY_BYTES) {
      return PAYLOAD_TOO_LARGE;
    }
    var result =
        RumIngest.normalize(new String(body, StandardCharsets.UTF_8), series(), clock.getAsLong());
    if (result.status() != NO_CONTENT) {
      return result.status();
    }
    // one event is at most three measurements; the budget counts measurements
    int wanted = result.measurements().size();
    int allowed = admit(clientKey(user, client), wanted);
    var measurements = result.measurements().subList(0, allowed);
    var spans = allowed < wanted ? java.util.List.<RumIngest.RumSpan>of() : result.spans();
    try {
      Observability.telemetry().recordRum(measurements, spans, flag(SPANS_PROPERTY));
    } catch (RuntimeException | LinkageError e) {
      log.debug("Could not record RUM measurements: {}", e.toString());
    }
    return allowed < wanted ? TOO_MANY_REQUESTS : NO_CONTENT;
  }

  static RumIngest.SeriesGuard series() {
    int cap = intSetting(MAX_SERIES_PROPERTY, DEFAULT_MAX_SERIES);
    var known = series;
    if (known == null || cap != seriesCap) {
      synchronized (ClientMetrics.class) {
        if (series == null || cap != seriesCap) {
          series = new RumIngest.SeriesGuard(cap);
          seriesCap = cap;
        }
        known = series;
      }
    }
    return known;
  }

  private static String clientKey(String user, String client) {
    if (user != null && !user.isBlank()) {
      return "user:" + user;
    }
    return client != null && !client.isBlank() ? "addr:" + client : "anonymous";
  }

  static int admit(String key, int wanted) {
    long now = clock.getAsLong();
    if (now - windowStartedAt >= 60_000 || WINDOW.size() > MAX_TRACKED_CLIENTS) {
      synchronized (WINDOW) {
        if (now - windowStartedAt >= 60_000 || WINDOW.size() > MAX_TRACKED_CLIENTS) {
          WINDOW.clear();
          windowStartedAt = now;
        }
      }
    }
    int cap = intSetting(MAX_MEASUREMENTS_PER_MINUTE_PROPERTY, DEFAULT_MAX_MEASUREMENTS_PER_MINUTE);
    var used = WINDOW.computeIfAbsent(key, k -> new int[1]);
    synchronized (used) {
      int granted = Math.max(0, Math.min(wanted, cap - used[0]));
      used[0] += granted;
      return granted;
    }
  }

  private static int intSetting(String key, int fallback) {
    var configured = MateuSettings.get(key);
    if (configured != null) {
      try {
        return Math.max(0, Integer.parseInt(configured.trim()));
      } catch (NumberFormatException ignored) {
        // the default
      }
    }
    return fallback;
  }

  /** Forgets the rate-limit windows and the series minted (tests). */
  static void reset() {
    WINDOW.clear();
    windowStartedAt = 0;
    var known = series;
    if (known != null) {
      known.reset();
    }
  }
}
