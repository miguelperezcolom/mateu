package io.mateu.core.infra;

import io.mateu.core.application.MountPaths;
import java.util.regex.Pattern;

/**
 * The concrete address of a UI whose path has parameters: {@code /orders/7} for a request to {@code
 * /orders/7/lines} of {@code @UI("/orders/:id")}. The generated controllers use it as the base url
 * of the page and of its actions. It is text of the caller that ends up in the page, so only plain
 * segments are taken; anything else has no address (the controllers answer 404).
 */
public final class MountAddress {

  /** What a browser leaves as it is in a path and is inert in markup, or percent-encoded. */
  private static final Pattern PLAIN_SEGMENT =
      Pattern.compile("(?:[A-Za-z0-9._~@:+,=-]|%[0-9A-Fa-f]{2})+");

  private MountAddress() {}

  /**
   * The first segments of the request, as many as {@code pattern} has, still percent-encoded; null
   * when they do not fit it or one is not plain.
   *
   * @param pattern the declared path ({@code /orders/:id})
   * @param requestPath the raw path of the request, context path included
   * @param contextPath the context path, null or {@code ""} for none
   */
  public static String of(String pattern, String requestPath, String contextPath) {
    if (requestPath == null) {
      return null;
    }
    var path = requestPath;
    if (contextPath != null && contextPath.length() > 1 && path.startsWith(contextPath + "/")) {
      path = path.substring(contextPath.length());
    }
    var declared = pattern.split("/");
    var asked = path.split("/", -1);
    if (asked.length < declared.length) {
      return null;
    }
    var address = new String[declared.length];
    for (int i = 0; i < declared.length; i++) {
      if (declared[i].startsWith(":")) {
        if (!isPlain(asked[i])) {
          return null;
        }
        address[i] = asked[i];
      } else {
        if (!declared[i].equals(asked[i]) && !declared[i].equals(MountPaths.decoded(asked[i]))) {
          return null;
        }
        address[i] = declared[i];
      }
    }
    var found = String.join("/", address);
    // /orders/logo.png is a file, as for the deep links
    return SpaFallback.isAsset(found) ? null : found;
  }

  private static boolean isPlain(String segment) {
    if (!PLAIN_SEGMENT.matcher(segment).matches()) {
      return false;
    }
    var value = MountPaths.decoded(segment);
    // an encoded slash, a dot segment (browsers resolve it) or a broken character is no value
    return !value.equals(".")
        && !value.equals("..")
        && value.chars().noneMatch(c -> "/\\?#\uFFFD".indexOf(c) >= 0 || Character.isISOControl(c));
  }
}
