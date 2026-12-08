package io.mateu.uidl.annotations;

/**
 * How dense an app's screens are drawn ({@code @App(density)}, YAML {@code AppShell.density}).
 * {@link #COMPACT} condenses every screen of the app — forms, listings and the shell's own chrome —
 * exactly like {@link Compact} does for one page: smaller control heights, tighter spacing and
 * smaller field labels; the font size stays the same. A page's own {@code @Compact} still applies
 * on top of a {@code DEFAULT} app. Since 3.0.23.
 */
@Experimental("app-wide density (3.0.23)")
public enum Density {
  /** The design system's ordinary spacing (the default). */
  DEFAULT,
  /** Condensed controls and spacing on every screen of the app. */
  COMPACT
}
