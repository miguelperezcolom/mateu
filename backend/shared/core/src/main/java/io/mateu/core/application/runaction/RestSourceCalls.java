package io.mateu.core.application.runaction;

import io.mateu.uidl.data.RestDataSource;
import io.mateu.uidl.data.RestSourceEntry;
import io.mateu.uidl.di.MateuBeanProvider;
import io.mateu.uidl.interfaces.HttpRequest;
import java.util.Map;
import java.util.Optional;

/**
 * Calls of a NAMED source of the REST catalogue made by the server on its own behalf — what an
 * offline dataset over REST sources pulls and pushes through (design/offline/protocol.md §7). The
 * same leg as a proxied {@code __restfetch__}: {@code ${secret.X}} resolved server-side, values
 * percent-encoded by position, a relative url against this server, the sample answered in sample
 * mode.
 */
public final class RestSourceCalls {

  private RestSourceCalls() {}

  /** A call that failed: the upstream status ({@code 0} = no answer) and what it said. */
  public static final class Failure extends RuntimeException {
    private final int status;
    private final String detail;

    Failure(int status, String message, String detail) {
      super(message);
      this.status = status;
      this.detail = detail;
    }

    /** The upstream status; 0 when the service gave no answer (refused, timed out, unreachable). */
    public int status() {
      return status;
    }

    /** What the service said about it (its error body, clipped), or null. */
    public String detail() {
      return detail;
    }
  }

  /** The catalogue entry named {@code name}, if the app declares it. */
  public static Optional<RestSourceEntry> entry(String name) {
    if (name == null || !MateuBeanProvider.isInitialized()) {
      return Optional.empty();
    }
    return registry().get(name);
  }

  /**
   * Calls the source named {@code name} with {@code state} and answers the parsed JSON body ({@code
   * Map.of()} for an empty one). Throws {@link Failure} on a ≥300 status or no answer, and {@link
   * IllegalArgumentException} for a name the catalogue does not hold.
   */
  public static Object call(String name, Map<String, Object> state, HttpRequest httpRequest) {
    var entry =
        entry(name).orElseThrow(() -> new IllegalArgumentException("No REST source named " + name));
    var source = entry.source() != null ? entry.source() : RestDataSource.builder().build();
    if (SampleSources.enabled() && entry.effectiveSample() != null) {
      var method = source.method() == null ? "GET" : source.method().toUpperCase();
      return "GET".equals(method) ? entry.effectiveSample() : Map.of();
    }
    var calls = new RestProxyCalls(registry(), null, SecretResolver::resolve);
    try {
      return calls.performRestCall(source, state, httpRequest);
    } catch (RestProxyCalls.RestProxyException e) {
      throw new Failure(e.status, e.getMessage(), e.detail);
    }
  }

  private static RestSourceRegistry registry() {
    return MateuBeanProvider.getSingletonBean(RestSourceRegistry.class);
  }
}
