package io.mateu.core.infra;

import static org.assertj.core.api.Assertions.assertThat;

import io.mateu.core.infra.observability.Observability;
import io.mateu.core.infra.observability.RumIngest;
import io.mateu.core.infra.observability.TelemetryTestSupport;
import io.opentelemetry.api.GlobalOpenTelemetry;
import io.opentelemetry.api.common.AttributeKey;
import io.opentelemetry.api.trace.Span;
import io.opentelemetry.api.trace.propagation.W3CTraceContextPropagator;
import io.opentelemetry.context.propagation.ContextPropagators;
import io.opentelemetry.sdk.OpenTelemetrySdk;
import io.opentelemetry.sdk.metrics.SdkMeterProvider;
import io.opentelemetry.sdk.metrics.data.HistogramPointData;
import io.opentelemetry.sdk.metrics.data.MetricData;
import io.opentelemetry.sdk.testing.exporter.InMemoryMetricReader;
import io.opentelemetry.sdk.testing.exporter.InMemorySpanExporter;
import io.opentelemetry.sdk.trace.SdkTracerProvider;
import io.opentelemetry.sdk.trace.export.SimpleSpanProcessor;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.atomic.AtomicReference;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

/** RUM's endpoint logic: the switch, the header, the limits, and what reaches OpenTelemetry. */
class ClientMetricsTest {

  static final String TRACE = "4bf92f3577b34da6a3ce929d0e0e4736";
  static final String BROWSER_SPAN = "00f067aa0ba902b7";
  static final String TP = "00-" + TRACE + "-" + BROWSER_SPAN + "-01";

  static InMemorySpanExporter spans;
  static InMemoryMetricReader metrics;

  @BeforeAll
  static void otel() {
    spans = InMemorySpanExporter.create();
    metrics = InMemoryMetricReader.create();
    var sdk =
        OpenTelemetrySdk.builder()
            .setTracerProvider(
                SdkTracerProvider.builder()
                    .addSpanProcessor(SimpleSpanProcessor.create(spans))
                    .build())
            .setMeterProvider(SdkMeterProvider.builder().registerMetricReader(metrics).build())
            .setPropagators(ContextPropagators.create(W3CTraceContextPropagator.getInstance()))
            .build();
    GlobalOpenTelemetry.resetForTest();
    GlobalOpenTelemetry.set(sdk);
    TelemetryTestSupport.resetOtel();
  }

  @AfterAll
  static void noOtel() {
    GlobalOpenTelemetry.resetForTest();
    TelemetryTestSupport.resetOtel();
  }

  @BeforeEach
  void on() {
    System.setProperty(ClientMetrics.ENABLED_PROPERTY, "true");
    ClientMetrics.reset();
    spans.reset();
  }

  @AfterEach
  void off() {
    for (var key :
        List.of(
            ClientMetrics.ENABLED_PROPERTY,
            ClientMetrics.SAMPLE_RATE_PROPERTY,
            ClientMetrics.TRACE_PROPAGATION_PROPERTY,
            ClientMetrics.SPANS_PROPERTY,
            ClientMetrics.MAX_MEASUREMENTS_PER_MINUTE_PROPERTY,
            ClientMetrics.MAX_SERIES_PROPERTY)) {
      System.clearProperty(key);
    }
    ClientMetrics.reset();
  }

  private static byte[] bytes(String s) {
    return s.getBytes(StandardCharsets.UTF_8);
  }

  static final String ACTION =
      "{\"v\":1,\"renderer\":\"vaadin\",\"events\":[{\"t\":\"action\",\"route\":\"/orders/42\","
          + "\"action\":\"save\",\"total\":412,\"network\":288,\"render\":124,\"outcome\":\"ok\","
          + "\"start\":"
          + System.currentTimeMillis()
          + ",\"traceparent\":\""
          + TP
          + "\"}]}";

  @Test
  void offByDefault_noHeaderAnd404() {
    System.clearProperty(ClientMetrics.ENABLED_PROPERTY);
    assertThat(ClientMetrics.enabled()).isFalse();
    assertThat(ClientMetrics.header()).isNull();
    assertThat(ClientMetrics.handle(bytes(ACTION), null, "1.2.3.4")).isEqualTo(404);
  }

  @Test
  void theHeaderTellsTheRateAndWhetherToPropagate() {
    assertThat(ClientMetrics.header()).isEqualTo("sample=0.1;traces=1");
    System.setProperty(ClientMetrics.SAMPLE_RATE_PROPERTY, "0.25");
    System.setProperty(ClientMetrics.TRACE_PROPAGATION_PROPERTY, "false");
    assertThat(ClientMetrics.header()).isEqualTo("sample=0.25;traces=0");
    System.setProperty(ClientMetrics.SAMPLE_RATE_PROPERTY, "7");
    assertThat(ClientMetrics.header()).startsWith("sample=1;");
    System.setProperty(ClientMetrics.SAMPLE_RATE_PROPERTY, "nope");
    assertThat(ClientMetrics.header()).startsWith("sample=0.1;");
  }

  @Test
  void limits() {
    assertThat(ClientMetrics.handle(null, null, null)).isEqualTo(400);
    assertThat(ClientMetrics.handle(bytes("[]"), null, null)).isEqualTo(400);
    assertThat(ClientMetrics.handle(new byte[ClientMetrics.MAX_BODY_BYTES + 1], null, null))
        .isEqualTo(413);
    assertThat(ClientMetrics.tooLarge(ClientMetrics.MAX_BODY_BYTES + 1)).isTrue();
    assertThat(ClientMetrics.isEndpoint("/app/mateu/v3/client-metrics")).isTrue();
    assertThat(ClientMetrics.isEndpoint("/app/mateu/v3/client-log")).isFalse();
  }

  @Test
  void measurementsAreRateLimitedPerClient() {
    System.setProperty(ClientMetrics.MAX_MEASUREMENTS_PER_MINUTE_PROPERTY, "4");
    assertThat(ClientMetrics.handle(bytes(ACTION), null, "1.2.3.4")).isEqualTo(204); // 3
    assertThat(ClientMetrics.handle(bytes(ACTION), null, "1.2.3.4")).isEqualTo(429); // 1 of 3
    assertThat(ClientMetrics.handle(bytes(ACTION), "ana", "1.2.3.4")).isEqualTo(204);
  }

  @Test
  void recordsHistogramsWithExemplarsAndARumSpanInTheBrowsersTrace() {
    assertThat(ClientMetrics.handle(bytes(ACTION), "ana", "1.2.3.4")).isEqualTo(204);

    var span =
        spans.getFinishedSpanItems().stream()
            .filter(s -> s.getName().equals("mateu.rum save /orders/:id"))
            .findFirst()
            .orElseThrow();
    assertThat(span.getTraceId()).isEqualTo(TRACE);
    assertThat(span.getParentSpanId()).isEqualTo(BROWSER_SPAN);
    assertThat(span.getAttributes().get(AttributeKey.longKey("mateu.rum.network_ms")))
        .isEqualTo(288L);
    assertThat(span.getEndEpochNanos() - span.getStartEpochNanos()).isEqualTo(412_000_000L);
    // no PII: the principal only keys the rate limit
    assertThat(span.getAttributes().asMap().values()).doesNotContain("ana", "1.2.3.4");

    var action = metric(RumIngest.ACTION_DURATION);
    assertThat(action.getUnit()).isEqualTo("s");
    List<HistogramPointData> points = new ArrayList<>(action.getHistogramData().getPoints());
    var total =
        points.stream()
            .filter(
                p ->
                    "total".equals(p.getAttributes().get(AttributeKey.stringKey("mateu.rum.phase")))
                        && "/orders/:id"
                            .equals(
                                p.getAttributes()
                                    .get(AttributeKey.stringKey("mateu.route.template"))))
            .findFirst()
            .orElseThrow();
    assertThat(total.getExemplars())
        .anySatisfy(e -> assertThat(e.getSpanContext().getTraceId()).isEqualTo(TRACE));
  }

  @Test
  void spansCanBeTurnedOff() {
    System.setProperty(ClientMetrics.SPANS_PROPERTY, "false");
    assertThat(ClientMetrics.handle(bytes(ACTION), null, "9.9.9.9")).isEqualTo(204);
    assertThat(spans.getFinishedSpanItems()).noneMatch(s -> s.getName().startsWith("mateu.rum"));
  }

  @Test
  void aClientErrorIsLoggedInsideTheTraceItNames() {
    var seen = new AtomicReference<String>();
    Observability.telemetry()
        .inRemoteTrace(TP, () -> seen.set(Span.current().getSpanContext().getTraceId()));
    assertThat(seen.get()).isEqualTo(TRACE);
    Observability.telemetry()
        .inRemoteTrace("garbage", () -> seen.set(Span.current().getSpanContext().getTraceId()));
    assertThat(seen.get()).isEqualTo("00000000000000000000000000000000");
    assertThat(
            ClientErrorLog.traceparentOf(
                "client-error {\"level\":\"error\",\"traceparent\":\"" + TP + "\"}"))
        .isEqualTo(TP);
    assertThat(ClientErrorLog.traceparentOf("client-error {\"level\":\"error\"}")).isNull();
  }

  private static MetricData metric(String name) {
    return metrics.collectAllMetrics().stream()
        .filter(m -> m.getName().equals(name))
        .findFirst()
        .orElseThrow();
  }
}
