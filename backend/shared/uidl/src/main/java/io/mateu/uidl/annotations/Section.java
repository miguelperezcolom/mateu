package io.mateu.uidl.annotations;

import java.lang.annotation.Documented;
import java.lang.annotation.ElementType;
import java.lang.annotation.Retention;
import java.lang.annotation.RetentionPolicy;
import java.lang.annotation.Target;

/** Created by miguel on 18/1/17. */
@Retention(RetentionPolicy.RUNTIME)
@Target({ElementType.FIELD, ElementType.METHOD, ElementType.ANNOTATION_TYPE})
@Documented
public @interface Section {

  String value();

  /**
   * Column count of this section's form layout. {@code 0} (the default) means unset: the section
   * inherits the form-level count ({@code @FormLayout(columns=…)} on the class, else the inferred
   * one: 1 column up to 6 visible fields, 2 from 7 on). Any explicit value ≥ 1 wins — including
   * {@code 1} to force single-column stacking on a form whose other sections stay multi-column.
   */
  int columns() default 0;

  String style() default "";

  /**
   * Name of the layout zone this section belongs to. When the form class is annotated with {@link
   * Zones}, sections sharing a zone are stacked together inside that zone's column, and the
   * declared zones are laid out side by side. Empty means no zone (classic full-width vertical
   * stacking).
   */
  String zone() default "";

  /**
   * When {@code true} the section card is pinned ({@code position: sticky}) so it stays in view
   * while the rest of the form scrolls. Useful for a reference/list section that should never leave
   * the viewport (e.g. a guests list on a long check-in screen).
   */
  boolean sticky() default false;

  /**
   * When {@code true} the section renders as a <b>property list</b>: every data field becomes a
   * read-only row (plain-text value, like {@code @PlainText}) with the label aligned left and the
   * value aligned right, rows separated by a divider line and stacked in a single column —
   * regardless of {@code columns}. Component-holding fields in the section are left untouched. Use
   * it for key-info panels (document data, booking summary) without annotating every field.
   */
  boolean propertyList() default false;

  /**
   * When {@code true} the section is not framed: no outlined card wrapper (border/background) and
   * no card padding — the section content sits bare on the page. Use it for bands whose content
   * already brings its own chrome (a header card, a progress banner) so it doesn't get
   * double-framed. Note frameless sections are not enumerated by the {@code @Toc} sections index
   * (the index anchors on section cards).
   */
  boolean frameless() default false;

  /**
   * The section's width when it is drawn as a panel beside others (a {@link FoldoutDetail}'s
   * foldout panels). {@code AUTO}, the default, sizes it by its content; the others fix it.
   */
  PanelWidth panelWidth() default PanelWidth.AUTO;

  /**
   * Section affordance (the Redwood {@code section} edit action): the name of an action method of
   * the form that edits this section — rendered as an "Edit" button on the section's title row.
   * Empty = none.
   */
  @Experimental("section affordances (since 3.0)")
  String editAction() default "";

  /**
   * Section affordance (the Redwood {@code section} add action): the name of an action method that
   * adds an item to this section (a guest, a line, a contact) — an "Add" button on the title row.
   * Empty = none.
   */
  @Experimental("section affordances (since 3.0)")
  String addAction() default "";

  /**
   * Section affordance (the Redwood {@code section} view-more action): the name of an action method
   * that shows the rest of what this section summarises — a "View more" link under the section's
   * content. Empty = none.
   */
  @Experimental("section affordances (since 3.0)")
  String viewMoreAction() default "";

  /**
   * A DENSE read-only header: every data field of the section becomes a property CELL (label above
   * value, small label, plain-text value) laid out in {@link #columns()} columns (4 when unset) —
   * the header of a master–detail record (an invoice above its lines). Component-holding and grid
   * fields stay as they are. Wins over {@link #propertyList()}.
   */
  @Experimental("dense header (since 3.0.23)")
  boolean dense() default false;
}
