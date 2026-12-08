package io.mateu.uidl.fluent;

/**
 * An app's DEFAULT colour scheme ({@code @App(defaultColorScheme)}, YAML {@code
 * defaultColorScheme:} on a {@code type: AppShell}): what the page is painted in until the user
 * flips the theme toggle — the user's choice, kept by the browser/device, always wins.
 *
 * <p>Lower-case constants: they are what a YAML file writes ({@code defaultColorScheme: dark}).
 */
public enum ColorScheme {
  /** The device's preference ({@code prefers-color-scheme}) — the behaviour before this existed. */
  system,
  /** Light, whatever the device prefers. */
  light,
  /** Dark, whatever the device prefers. */
  dark
}
