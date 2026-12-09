package io.mateu.dtos;

import com.fasterxml.jackson.annotation.JsonIgnoreProperties;
import java.util.Collections;
import java.util.Map;
import lombok.Builder;

/**
 * The inbound wire request. Unknown properties are IGNORED because federation puts two independent
 * deployments on this contract: a shell built against a newer Mateu sends fields (the last one
 * added was {@code knownStructureHash}) that an older service has never heard of. Rejecting them
 * makes the remote answer HTTP 400 to the shell's server-to-server call — which is exactly the
 * deep-link path, so the screen works through the menu (the browser talks to the remote directly,
 * with its own older-shaped request) and fails by URL.
 */
@JsonIgnoreProperties(ignoreUnknown = true)
@Builder
public record RunActionRqDto(
    Map<String, Object> componentState,
    Map<String, Object> appState,
    Map<String, Object> parameters,
    String initiatorComponentId,
    String consumedRoute,
    String actionId,
    String route,
    String serverSideType,
    String serverSideComponentRoute,
    /**
     * The structure hash (ETag) the client currently holds for this route's component, from its
     * client-side structure cache. When it matches the hash of the structure the server would send,
     * the server OMITS the component from the response (sending only state/data) so the client
     * reuses its cached structure. Null for clients that don't cache (old clients / cache miss),
     * which always get the full structure. See {@code ServerSideComponentDto.structureHash}.
     */
    String knownStructureHash,
    /**
     * Set when the request comes from a micro frontend embedded with a chrome ({@code NONE}, {@code
     * COMPACT} or {@code PAGE}): the answer is a block inside another page, not the window, so the
     * server sends no window commands ({@code SetWindowTitle}, {@code SetFavicon}, {@code
     * PushStateToHistory}). Null for a top-level request (and for every older client).
     */
    String embeddedChrome,
    /**
     * Where the request came from (how it was triggered, which control, which field), as the client
     * tells it. Null for older clients. Informative only: never an authorisation input.
     */
    ActionOriginDto origin) {

  public RunActionRqDto {
    componentState =
        componentState != null ? Collections.unmodifiableMap(componentState) : Map.of();
    appState = appState != null ? Collections.unmodifiableMap(appState) : Map.of();
  }

  /** The request as it was before {@code origin}: an origin nobody told. */
  public RunActionRqDto(
      Map<String, Object> componentState,
      Map<String, Object> appState,
      Map<String, Object> parameters,
      String initiatorComponentId,
      String consumedRoute,
      String actionId,
      String route,
      String serverSideType,
      String serverSideComponentRoute,
      String knownStructureHash,
      String embeddedChrome) {
    this(
        componentState,
        appState,
        parameters,
        initiatorComponentId,
        consumedRoute,
        actionId,
        route,
        serverSideType,
        serverSideComponentRoute,
        knownStructureHash,
        embeddedChrome,
        null);
  }

  /** The request as it was before {@code embeddedChrome}: a top-level one. */
  public RunActionRqDto(
      Map<String, Object> componentState,
      Map<String, Object> appState,
      Map<String, Object> parameters,
      String initiatorComponentId,
      String consumedRoute,
      String actionId,
      String route,
      String serverSideType,
      String serverSideComponentRoute,
      String knownStructureHash) {
    this(
        componentState,
        appState,
        parameters,
        initiatorComponentId,
        consumedRoute,
        actionId,
        route,
        serverSideType,
        serverSideComponentRoute,
        knownStructureHash,
        null,
        null);
  }

  /** Whether the request comes from a micro frontend embedded without the window's chrome. */
  @com.fasterxml.jackson.annotation.JsonIgnore
  public boolean embedded() {
    return embeddedChrome != null && !embeddedChrome.isBlank();
  }

  public Map<String, Object> componentState() {
    return Collections.unmodifiableMap(componentState);
  }

  public Map<String, Object> appState() {
    return Collections.unmodifiableMap(appState);
  }

  /**
   * Names the request without its VALUES: the states and parameters carry whatever the user typed
   * (passwords, personal data, tokens), and a record's default toString would put all of it in any
   * log line that mentions the request. Only the keys are shown.
   */
  @Override
  public String toString() {
    return "RunActionRqDto[route="
        + route
        + ", consumedRoute="
        + consumedRoute
        + ", actionId="
        + actionId
        + ", serverSideType="
        + serverSideType
        + ", serverSideComponentRoute="
        + serverSideComponentRoute
        + (embedded() ? ", embeddedChrome=" + embeddedChrome : "")
        + (origin != null ? ", origin=" + origin : "")
        + ", initiatorComponentId="
        + initiatorComponentId
        + ", componentState="
        + redacted(componentState)
        + ", appState="
        + redacted(appState)
        + ", parameters="
        + redacted(parameters)
        + "]";
  }

  /** {@code <redacted keys=[a, b]>}: the keys of a state map, never its values. */
  public static String redacted(Map<String, ?> map) {
    if (map == null) {
      return "null";
    }
    return "<redacted keys=" + new java.util.TreeSet<>(map.keySet()) + ">";
  }
}
