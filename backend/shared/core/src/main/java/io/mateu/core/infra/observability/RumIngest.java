package io.mateu.core.infra.observability;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;
import java.util.regex.Pattern;

/**
 * Real User Monitoring: what a renderer's {@code POST …/mateu/v3/client-metrics} body becomes — the
 * measurements to record and the {@code mateu.rum} spans to write. PURE (no OpenTelemetry type, no
 * I/O), pinned with the other backends by {@code conformance/rum/ingest.json}; see {@code
 * design/rum.md}.
 *
 * <p>The body is a closed schema: only known event types, known fields, numbers and validated
 * identifiers survive. No text the user typed can reach a metric: routes are templated (the same
 * rules as the request metric, {@link TelemetryNames#routeTemplate}), action ids and routes are
 * checked against a charset and a length, every enum against an allow-list — anything else is
 * {@value TelemetryNames#OTHER}. A per-process {@link SeriesGuard} caps the (route, action) pairs
 * RUM may mint, since the endpoint is open to anonymous callers.
 */
public final class RumIngest {

  public static final String ACTION_DURATION = "mateu.rum.action.duration";
  public static final String WEB_VITAL_DURATION = "mateu.rum.web_vital.duration";
  public static final String CLS = "mateu.rum.cls";
  public static final String LONG_TASK_DURATION = "mateu.rum.long_task.duration";

  public static final String ROUTE_TEMPLATE = "mateu.route.template";
  public static final String ACTION = "mateu.action";
  public static final String RENDERER = "mateu.renderer";
  public static final String PHASE = "mateu.rum.phase";
  public static final String OUTCOME = "mateu.outcome";
  public static final String VITAL = "mateu.rum.vital";

  /** Events beyond this many in one body are ignored. */
  public static final int MAX_EVENTS_PER_BODY = 50;

  /** A duration above ten minutes is not a measurement, it is a bug or a forgery: dropped. */
  static final double MAX_DURATION_MS = 600_000;

  static final double MAX_CLS = 100;

  /** The series key part for page-level events (vitals, long tasks), which have no action. */
  static final String PAGE = "__page__";

  private static final Set<String> RENDERERS =
      Set.of(
          "vaadin",
          "vaadin-aura",
          "redwood",
          "primer",
          "ui5",
          "slds",
          "react-native",
          "intellij",
          "vscode");
  private static final Set<String> OUTCOMES = Set.of("ok", "error", "cancelled");
  private static final Set<String> DURATION_VITALS = Set.of("lcp", "inp", "ttfb", "fcp");
  private static final List<String> PHASES = List.of("total", "network", "render");

  private static final Pattern ROUTE_CHARS = Pattern.compile("[A-Za-z0-9_\\-./:~]{1,200}");
  private static final Pattern ACTION_CHARS = Pattern.compile("[A-Za-z0-9_\\-.:/#@]{1,128}");
  private static final Pattern TRACEPARENT =
      Pattern.compile("00-([0-9a-f]{32})-([0-9a-f]{16})-([0-9a-f]{2})");

  private static final ObjectMapper MAPPER = new ObjectMapper();

  private RumIngest() {}

  /** One recording: instrument, value in its unit (seconds, or unitless for CLS), attributes. */
  public record Measurement(
      String instrument,
      double value,
      Map<String, String> attributes,
      String traceId,
      String parentSpanId) {}

  /** A {@code mateu.rum} span standing for the browser's wait, child of the browser span. */
  public record RumSpan(
      String name,
      String traceId,
      String parentSpanId,
      long startEpochMillis,
      long durationMillis,
      Map<String, Object> attributes) {}

  /** What a body comes to: the status to answer and what to record. */
  public record Result(int status, List<Measurement> measurements, List<RumSpan> spans) {

    static Result badRequest() {
      return new Result(400, List.of(), List.of());
    }
  }

  /** The (route template, action) pairs RUM has minted, capped. */
  public static final class SeriesGuard {
    private final int cap;
    private final Set<String> keys = ConcurrentHashMap.newKeySet();

    public SeriesGuard(int cap) {
      this.cap = Math.max(0, cap);
    }

    /** {route, action} as measured: both {@value TelemetryNames#OTHER} past the cap. */
    String[] admit(String route, String action) {
      var key = route + " " + action;
      if (!keys.contains(key)) {
        if (keys.size() >= cap) {
          return new String[] {TelemetryNames.OTHER, TelemetryNames.OTHER};
        }
        keys.add(key);
      }
      return new String[] {route, action};
    }

    public void reset() {
      keys.clear();
    }
  }

  /** The body, normalised. {@code now} is the server's clock (epoch ms), for the spans' start. */
  public static Result normalize(String body, SeriesGuard guard, long now) {
    JsonNode root;
    try {
      root = MAPPER.readTree(body);
    } catch (Exception e) {
      return Result.badRequest();
    }
    if (root == null || !root.isObject()) {
      return Result.badRequest();
    }
    var events = root.get("events");
    if (events == null || !events.isArray()) {
      return Result.badRequest();
    }
    var renderer = renderer(root.get("renderer"));
    List<Measurement> measurements = new ArrayList<>();
    List<RumSpan> spans = new ArrayList<>();
    int seen = 0;
    for (JsonNode event : events) {
      if (seen++ >= MAX_EVENTS_PER_BODY) {
        break;
      }
      if (event == null || !event.isObject()) {
        continue;
      }
      var type = text(event.get("t"));
      if ("vital".equals(type)) {
        vital(event, renderer, guard, measurements);
      } else if ("action".equals(type)) {
        action(event, renderer, guard, now, measurements, spans);
      } else if ("longtask".equals(type)) {
        longTask(event, renderer, guard, measurements);
      }
    }
    return new Result(204, measurements, spans);
  }

  private static void vital(
      JsonNode event, String renderer, SeriesGuard guard, List<Measurement> out) {
    var name = text(event.get("name"));
    if (name == null) {
      return;
    }
    name = name.toLowerCase(Locale.ROOT);
    var value = number(event.get("value"));
    if (value == null) {
      return;
    }
    boolean cls = "cls".equals(name);
    if (cls ? value > MAX_CLS : !DURATION_VITALS.contains(name) || value > MAX_DURATION_MS) {
      return;
    }
    var route = guard.admit(route(event.get("route")), PAGE)[0];
    if (cls) {
      out.add(new Measurement(CLS, value, page(route, renderer, null), null, null));
    } else {
      out.add(
          new Measurement(
              WEB_VITAL_DURATION, value / 1000d, page(route, renderer, name), null, null));
    }
  }

  private static void longTask(
      JsonNode event, String renderer, SeriesGuard guard, List<Measurement> out) {
    var value = number(event.get("value"));
    if (value == null || value > MAX_DURATION_MS) {
      return;
    }
    var route = guard.admit(route(event.get("route")), PAGE)[0];
    out.add(
        new Measurement(
            LONG_TASK_DURATION, value / 1000d, page(route, renderer, null), null, null));
  }

  private static void action(
      JsonNode event,
      String renderer,
      SeriesGuard guard,
      long now,
      List<Measurement> out,
      List<RumSpan> spans) {
    var total = number(event.get("total"));
    if (total == null || total > MAX_DURATION_MS) {
      return;
    }
    var key = guard.admit(route(event.get("route")), action(event.get("action")));
    var outcome = outcome(event.get("outcome"));
    var trace = traceOf(text(event.get("traceparent")));
    String traceId = trace == null ? null : trace[0];
    String parentSpanId = trace == null ? null : trace[1];
    Map<String, Double> phases = new LinkedHashMap<>();
    phases.put("total", total);
    for (var phase : PHASES.subList(1, PHASES.size())) {
      var value = number(event.get(phase));
      if (value != null && value <= MAX_DURATION_MS) {
        phases.put(phase, value);
      }
    }
    for (var phase : phases.entrySet()) {
      Map<String, String> attributes = new LinkedHashMap<>();
      attributes.put(ROUTE_TEMPLATE, key[0]);
      attributes.put(ACTION, key[1]);
      attributes.put(RENDERER, renderer);
      attributes.put(PHASE, phase.getKey());
      attributes.put(OUTCOME, outcome);
      out.add(
          new Measurement(
              ACTION_DURATION, phase.getValue() / 1000d, attributes, traceId, parentSpanId));
    }
    if (traceId != null) {
      long duration = Math.round(total);
      var start = number(event.get("start"));
      long startAt =
          start != null && Math.abs(start - now) <= MAX_DURATION_MS
              ? Math.round(start)
              : now - duration;
      Map<String, Object> attributes = new LinkedHashMap<>();
      attributes.put(ROUTE_TEMPLATE, key[0]);
      attributes.put(ACTION, key[1]);
      attributes.put(RENDERER, renderer);
      attributes.put(OUTCOME, outcome);
      if (phases.containsKey("network")) {
        attributes.put("mateu.rum.network_ms", Math.round(phases.get("network")));
      }
      if (phases.containsKey("render")) {
        attributes.put("mateu.rum.render_ms", Math.round(phases.get("render")));
      }
      spans.add(
          new RumSpan(
              spanName(key[1], key[0]), traceId, parentSpanId, startAt, duration, attributes));
    }
  }

  /**
   * {trace id, span id} of a valid, SAMPLED W3C traceparent (version 00), else null — an unsampled
   * trace is not one the backend keeps, so nothing links to it.
   */
  public static String[] traceOf(String traceparent) {
    if (traceparent == null) {
      return null;
    }
    var m = TRACEPARENT.matcher(traceparent);
    if (!m.matches()
        || m.group(1).matches("0+")
        || m.group(2).matches("0+")
        || (Integer.parseInt(m.group(3), 16) & 1) != 1) {
      return null;
    }
    return new String[] {m.group(1), m.group(2)};
  }

  static String spanName(String action, String route) {
    return "mateu.rum " + action + " " + route;
  }

  private static Map<String, String> page(String route, String renderer, String vital) {
    Map<String, String> attributes = new LinkedHashMap<>();
    attributes.put(ROUTE_TEMPLATE, route);
    attributes.put(RENDERER, renderer);
    if (vital != null) {
      attributes.put(VITAL, vital);
    }
    return attributes;
  }

  static String route(JsonNode node) {
    var raw = text(node);
    var template = TelemetryNames.routeTemplate(raw == null ? "" : raw);
    return ROUTE_CHARS.matcher(template).matches() ? template : TelemetryNames.OTHER;
  }

  static String action(JsonNode node) {
    var raw = text(node);
    if (raw == null || raw.isEmpty()) {
      return TelemetryNames.LOAD;
    }
    return ACTION_CHARS.matcher(raw).matches() ? raw : TelemetryNames.OTHER;
  }

  static String renderer(JsonNode node) {
    var raw = text(node);
    if (raw == null) {
      return TelemetryNames.OTHER;
    }
    var name = raw.toLowerCase(Locale.ROOT);
    return RENDERERS.contains(name) ? name : TelemetryNames.OTHER;
  }

  static String outcome(JsonNode node) {
    var raw = text(node);
    if (raw == null) {
      return "ok";
    }
    return OUTCOMES.contains(raw) ? raw : TelemetryNames.OTHER;
  }

  private static String text(JsonNode node) {
    return node != null && node.isTextual() ? node.asText() : null;
  }

  /** A finite, non-negative JSON number, else null (a string "1200" is not a number). */
  private static Double number(JsonNode node) {
    if (node == null || !node.isNumber()) {
      return null;
    }
    var value = node.asDouble();
    return Double.isFinite(value) && value >= 0 ? value : null;
  }
}
