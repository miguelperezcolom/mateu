package io.mateu.uidl.data;

import io.mateu.uidl.annotations.Experimental;

/**
 * The renderer a Mateu PROJECT paints its UI with — chosen once, in {@code specs/ui/project.yaml}
 * ({@link ProjectSettings}), not page by page.
 *
 * <p>Each constant also names the Maven artifact that serves it, and this is the ONLY place that
 * mapping lives: the server's mismatch check, the static bundle goal and the IDE wizards all ask
 * {@link #artifactId()} rather than spelling the coordinates themselves, so renaming the artifacts
 * is a one-line change here.
 */
@Experimental("the project descriptor (project.yaml)")
public enum ProjectRenderer {

  /** The Vaadin/Lumo web renderer — the default. Served by {@code io.mateu:mateu-vaadin}. */
  vaadin("mateu-vaadin"),

  /**
   * The Redwood renderer: an Oracle Visual Builder app (JET + Spectra, loaded from Oracle's CDN).
   * Served by {@code io.mateu:mateu-redwood}.
   */
  redwood("mateu-redwood"),
  /**
   * The GitHub Primer renderer: Primer React over the React Native renderer's core (preview).
   * Served by {@code io.mateu:mateu-primer}.
   */
  primer("mateu-primer"),
  /**
   * The SAP renderer: SAP's UI5 Web Components and Fiori floorplans over the React Native
   * renderer's core (preview). Served by {@code io.mateu:mateu-ui5}.
   */
  ui5("mateu-ui5"),
  /**
   * The Salesforce renderer: the Lightning Design System's blueprints drawn in React, over the
   * React Native renderer's core (preview). Served by {@code io.mateu:mateu-slds}.
   */
  slds("mateu-slds"),
  /**
   * The Vaadin web renderer themed with Vaadin's Aura instead of Lumo: the same components and
   * behaviour as {@link #vaadin}. Served by {@code io.mateu:mateu-vaadin-aura}.
   */
  aura("mateu-vaadin-aura");

  /** The group id every renderer artifact is published under. */
  public static final String GROUP_ID = "io.mateu";

  private final String artifactId;

  ProjectRenderer(String artifactId) {
    this.artifactId = artifactId;
  }

  /** The Maven artifact id of the jar that serves this renderer (group {@link #GROUP_ID}). */
  public String artifactId() {
    return artifactId;
  }

  /** {@code groupId:artifactId}, for messages. */
  public String coordinates() {
    return GROUP_ID + ":" + artifactId;
  }

  /** The renderer a value names (case-insensitive), or {@code null} when it names none. */
  public static ProjectRenderer parse(String value) {
    if (value == null) {
      return null;
    }
    for (var renderer : values()) {
      if (renderer.name().equalsIgnoreCase(value.trim())) {
        return renderer;
      }
    }
    return null;
  }
}
