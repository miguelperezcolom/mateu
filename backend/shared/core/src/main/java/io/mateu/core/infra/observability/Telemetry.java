package io.mateu.core.infra.observability;

import io.mateu.uidl.interfaces.HttpRequest;
import java.util.Map;

/**
 * Where a request's spans and metrics go: OpenTelemetry when its API is on the classpath ({@link
 * OtelTelemetry}), nowhere otherwise ({@link #NOOP}). Every OpenTelemetry type is referenced from
 * {@link OtelTelemetry} only, so an application without the API never loads one.
 */
public interface Telemetry {

  /** The span of one request, started; {@link #NOOP_REQUEST} when nothing records it. */
  RequestSpan startRequest(RequestObservation observation, HttpRequest httpRequest);

  /** A child span of the request's, current on this thread until closed. */
  ChildSpan child(HttpRequest httpRequest, String name, Map<String, Object> attributes);

  /** A child span for something that already happened (it took {@code durationMillis}). */
  void recordChild(
      HttpRequest httpRequest,
      String name,
      long durationMillis,
      Map<String, Object> attributes,
      String error);

  /**
   * Records what a renderer measured (Real User Monitoring, {@link RumIngest}): each measurement in
   * the trace context it names (an exemplar links the bucket to the trace), and — when {@code
   * withSpans} — each {@code mateu.rum} span as a child of the browser's span.
   */
  default void recordRum(
      java.util.List<RumIngest.Measurement> measurements,
      java.util.List<RumIngest.RumSpan> spans,
      boolean withSpans) {}

  /**
   * Runs {@code work} inside the trace a W3C {@code traceparent} names (a sampled, valid one), so a
   * log line written meanwhile is stamped with that trace's ids by whatever log correlation the app
   * has (the OpenTelemetry agent, Spring Boot, Datadog). Without one, it just runs.
   */
  default void inRemoteTrace(String traceparent, Runnable work) {
    work.run();
  }

  interface RequestSpan {
    /** Makes the request's span current on this thread, until the returned scope closes. */
    AutoCloseable makeCurrent();

    /** Ends the span and records the request's metrics. */
    void end(RequestObservation observation);
  }

  interface ChildSpan extends AutoCloseable {
    void attribute(String key, Object value);

    void failed(String description);

    @Override
    void close();
  }

  RequestSpan NOOP_REQUEST =
      new RequestSpan() {
        @Override
        public AutoCloseable makeCurrent() {
          return () -> {};
        }

        @Override
        public void end(RequestObservation observation) {}
      };

  ChildSpan NOOP_CHILD =
      new ChildSpan() {
        @Override
        public void attribute(String key, Object value) {}

        @Override
        public void failed(String description) {}

        @Override
        public void close() {}
      };

  Telemetry NOOP =
      new Telemetry() {
        @Override
        public RequestSpan startRequest(RequestObservation observation, HttpRequest httpRequest) {
          return NOOP_REQUEST;
        }

        @Override
        public ChildSpan child(
            HttpRequest httpRequest, String name, Map<String, Object> attributes) {
          return NOOP_CHILD;
        }

        @Override
        public void recordChild(
            HttpRequest httpRequest,
            String name,
            long durationMillis,
            Map<String, Object> attributes,
            String error) {}
      };
}
