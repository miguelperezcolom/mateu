package io.mateu.core.infra;

import io.mateu.core.infra.reflection.ClassLoaders;
import io.mateu.core.infra.reflection.MetaAnnotations;
import io.mateu.uidl.annotations.App;
import io.mateu.uidl.fluent.ColorScheme;

/**
 * An app's DEFAULT colour scheme ({@code @App(defaultColorScheme)}, YAML {@code
 * defaultColorScheme:}) on the wire and on the served page.
 *
 * <p>The page carries it as {@code <meta name="mateu-color-scheme" content="dark">} right after
 * {@code <head>}, ahead of the renderer's early theme script ({@code assets/mateu-theme.js}), which
 * paints that scheme before the first frame unless the user stored a choice of their own — so the
 * page never flashes the other scheme. {@code system} (the default) writes nothing: the device
 * decides, as before.
 */
public final class ColorSchemes {

  /** The name of the meta tag that carries the app's default scheme. */
  public static final String META = "mateu-color-scheme";

  private ColorSchemes() {}

  /** {@code "light"} / {@code "dark"}, or null for {@code system} / undeclared. */
  public static String wireValue(ColorScheme scheme) {
    return scheme == null || scheme == ColorScheme.system ? null : scheme.name();
  }

  /** The scheme a {@code @UI} class declares with {@code @App(defaultColorScheme)}, else null. */
  public static String ofUi(String uiId) {
    if (uiId == null || uiId.isBlank()) {
      return null;
    }
    try {
      Class<?> type = ClassLoaders.forName(uiId);
      if (!MetaAnnotations.isPresent(type, App.class)) {
        return null;
      }
      return wireValue(MetaAnnotations.find(type, App.class).defaultColorScheme());
    } catch (RuntimeException e) {
      return null;
    }
  }

  /**
   * {@code html} with the {@code mateu-color-scheme} meta right after {@code <head>} (before any
   * script); unchanged for a null scheme, a page without {@code <head>}, or one that has it.
   */
  public static String head(String html, String scheme) {
    if (html == null || scheme == null || html.contains("name=\"" + META + "\"")) {
      return html;
    }
    if (!"light".equals(scheme) && !"dark".equals(scheme)) {
      return html;
    }
    int end = headOpenEnd(html);
    if (end < 0) {
      return html;
    }
    return html.substring(0, end)
        + "<meta name=\""
        + META
        + "\" content=\""
        + scheme
        + "\">"
        + html.substring(end);
  }

  /**
   * The index just past the first {@code <head>} / {@code <head …>} open tag, or -1 — a plain scan
   * (a backtracking regex over page input was flagged as a ReDoS risk).
   */
  static int headOpenEnd(String html) {
    for (int at = html.indexOf("<head"); at >= 0; at = html.indexOf("<head", at + 5)) {
      if (at + 5 >= html.length()) {
        return -1;
      }
      char next = html.charAt(at + 5);
      if (next == '>') {
        return at + 6;
      }
      if (Character.isWhitespace(next)) {
        int close = html.indexOf('>', at + 5);
        return close < 0 ? -1 : close + 1;
      }
    }
    return -1;
  }
}
