package io.mateu.core.domain.out;

import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;
import java.util.regex.Pattern;
import lombok.extern.slf4j.Slf4j;

/**
 * Renderers and flows that wait: a renderer built before {@value #FLOWS_SINCE} ignores a {@code
 * Flow} command, so the operator is told once per such renderer which version to upgrade it to.
 * Lives in the domain because the action mapper (domain) notes it; it reads only the request's
 * header value.
 */
@Slf4j
public final class FlowRenderers {

  /** The request header naming the renderer. */
  public static final String HEADER = "X-Mateu-Renderer";

  private static final Pattern WIRE = Pattern.compile("wire/(\\d+)\\.(\\d+)");

  /** How many distinct renderer values are remembered (and warned about) per process. */
  static final int MAX_REMEMBERED = 100;

  private FlowRenderers() {}

  /** The first Mateu release whose renderers run a flow that waits (a {@code Flow} command). */
  public static final String FLOWS_SINCE = "3.5.0";

  /**
   * The token a renderer that runs flows that wait adds to its header ({@code vaadin/0.0.16
   * wire/3.0 flows/1}). Renderer versions are package versions, not Mateu releases, so the token,
   * not the version, says what the renderer can do.
   */
  public static final String FLOWS_TOKEN = "flows/";

  private static final Set<String> WARNED_FLOWS = ConcurrentHashMap.newKeySet();

  /**
   * Called when an answer carries a flow that waits: a renderer older than {@value #FLOWS_SINCE}
   * ignores that command (its button does nothing, which is safe), so the operator is told once per
   * renderer which version to upgrade it to.
   */
  public static void noteFlowFor(String headerValue) {
    if (!predatesFlows(headerValue)) {
      return;
    }
    var value = headerValue.trim();
    if (value.length() > 200) {
      value = value.substring(0, 200);
    }
    if (WARNED_FLOWS.size() >= MAX_REMEMBERED || !WARNED_FLOWS.add(value)) {
      return;
    }
    log.warn(
        "Renderer '{}' does not run flows that wait (steps with onSuccess, onError or when): its"
            + " buttons with such a flow do nothing. Upgrade it to Mateu {} or later.",
        value.replaceAll("[\\r\\n]", " "),
        FLOWS_SINCE);
  }

  /**
   * Whether the header names a first-party renderer (it says its wire) that does not say it runs
   * flows that wait: one built before {@value #FLOWS_SINCE}.
   */
  static boolean predatesFlows(String headerValue) {
    if (headerValue == null || headerValue.isBlank()) {
      return false;
    }
    return WIRE.matcher(headerValue).find() && !headerValue.contains(FLOWS_TOKEN);
  }

  /** Forgets the values already warned about (tests). */
  static void reset() {
    WARNED_FLOWS.clear();
  }
}
