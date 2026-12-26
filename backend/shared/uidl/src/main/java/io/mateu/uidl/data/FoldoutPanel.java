package io.mateu.uidl.data;

import io.mateu.uidl.annotations.Experimental;
import io.mateu.uidl.fluent.Component;
import lombok.Builder;

/**
 * One lateral panel of a {@link FoldoutLayout}: a category of information associated to the record
 * shown in the overview. Closed panels render as a narrow strip with the rotated title; clicking
 * folds them out. {@code open} controls the initial state. {@code width} is an optional CSS length
 * (e.g. {@code "40rem"}) for the expanded panel — null keeps the renderer's default section width,
 * so panels can size to their content (a wide checklist, a narrow property list). {@code autoOpen}
 * = the author did not decide: the renderer opens the panel when it fits in the row (declaration
 * order, after the panels declared open), else draws it folded — {@code open} is then ignored.
 */
@Builder
public record FoldoutPanel(
    String id,
    String title,
    String subtitle,
    String icon,
    boolean open,
    String width,
    Component content,
    /**
     * What the panel shows while it is FOLDED (the Redwood foldout-panel {@code summary} slot): a
     * compact digest — a count, a status, a total — drawn in the collapsed strip under the rotated
     * title, so the user can tell whether it is worth opening. Null = title only.
     */
    @Experimental("foldout panel summaries (since 3.0)") Component summary,
    String style,
    String cssClasses,
    /**
     * True = the author did not declare {@code open}: the renderer opens the panel while it fits in
     * the available width (in declaration order) and folds it otherwise. Null/false = {@code open}
     * decides, as before. A YAML panel without {@code open:} gets {@code autoOpen: true}.
     */
    @Experimental("foldout auto-open (since 3.0)") Boolean autoOpen,
    /** How it loads after the page; null = with it. */
    @io.mateu.uidl.annotations.Experimental("parts that load after the page (since 3.5)") Load load)
    implements Component {

  /** The shape before {@code load}, kept so code compiled against it keeps linking. */
  public FoldoutPanel(
      String id,
      String title,
      String subtitle,
      String icon,
      boolean open,
      String width,
      Component content,
      Component summary,
      String style,
      String cssClasses,
      Boolean autoOpen) {
    this(
        id,
        title,
        subtitle,
        icon,
        open,
        width,
        content,
        summary,
        style,
        cssClasses,
        autoOpen,
        null);
  }

  /** The 3.0-alpha.409 shape (no autoOpen), kept so code compiled against it keeps linking. */
  public FoldoutPanel(
      String id,
      String title,
      String subtitle,
      String icon,
      boolean open,
      String width,
      Component content,
      Component summary,
      String style,
      String cssClasses) {
    this(id, title, subtitle, icon, open, width, content, summary, style, cssClasses, null);
  }

  /** The 3.0-alpha.408 shape (no summary), kept so code compiled against it keeps linking. */
  public FoldoutPanel(
      String id,
      String title,
      String subtitle,
      String icon,
      boolean open,
      String width,
      Component content,
      String style,
      String cssClasses) {
    this(id, title, subtitle, icon, open, width, content, null, style, cssClasses, null);
  }
}
