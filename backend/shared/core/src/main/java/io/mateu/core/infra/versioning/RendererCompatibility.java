package io.mateu.core.infra.versioning;

import io.mateu.dtos.UIIncrementDto;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;
import java.util.regex.Pattern;
import lombok.extern.slf4j.Slf4j;

/**
 * Reads the {@value #HEADER} request header every first-party renderer sends ({@code
 * <name>/<version> wire/<major>.<minor>}, e.g. {@code vaadin/3.0.0 wire/3.0}) and warns, once per
 * distinct value, when the renderer was built for another wire major than this server speaks. The
 * renderer shows its own message to the user; this is the operator's side of it. Nothing is
 * refused: a renderer of another major may still render most screens.
 */
@Slf4j
public final class RendererCompatibility {

  /** The request header naming the renderer. */
  public static final String HEADER = "X-Mateu-Renderer";

  private static final Pattern WIRE = Pattern.compile("wire/(\\d+)\\.(\\d+)");

  /** How many distinct renderer values are remembered (and warned about) per process. */
  static final int MAX_REMEMBERED = 100;

  private static final Set<String> WARNED = ConcurrentHashMap.newKeySet();

  private RendererCompatibility() {}

  /** Checks one request's header value (null when the request carried none). */
  public static void check(String headerValue) {
    if (!isMismatch(headerValue)) {
      return;
    }
    var value = headerValue.trim();
    if (value.length() > 200) {
      value = value.substring(0, 200);
    }
    if (WARNED.size() >= MAX_REMEMBERED || !WARNED.add(value)) {
      return;
    }
    log.warn(
        "Renderer '{}' speaks another wire major than this server ({}). Upgrade the renderer or the"
            + " server so their majors match.",
        value.replaceAll("[\\r\\n]", " "),
        UIIncrementDto.WIRE_VERSION);
  }

  /** Whether the header names a wire whose major differs from this server's. */
  static boolean isMismatch(String headerValue) {
    if (headerValue == null || headerValue.isBlank()) {
      return false;
    }
    var matcher = WIRE.matcher(headerValue);
    if (!matcher.find()) {
      return false;
    }
    var serverMajor = UIIncrementDto.WIRE_VERSION.split("\\.")[0];
    return !matcher.group(1).equals(serverMajor);
  }

  /** The first Mateu release whose renderers run a flow that waits (a {@code Flow} command). */
  public static final String FLOWS_SINCE = "3.4.0";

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
    WARNED.clear();
    WARNED_FLOWS.clear();
  }
}
