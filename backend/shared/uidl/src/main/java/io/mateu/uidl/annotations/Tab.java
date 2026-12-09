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
public @interface Tab {

  String value() default "";

  int order() default 0;

  /**
   * Keyboard shortcut that selects this tab, e.g. {@code "alt+1"} or {@code "ctrl+shift+p"}. Same
   * syntax as {@code @Action(shortcut=...)}: {@code +}-separated modifiers ({@code ctrl}, {@code
   * alt}, {@code shift}, {@code meta}) and the key. Empty means no shortcut.
   */
  String shortcut() default "";

  /**
   * When {@code true} this tab is the one selected when its tab strip first renders (instead of the
   * default first tab). If several tabs in the same strip declare {@code open=true}, the first one
   * wins. Independent of {@link #shortcut()}, which only selects the tab on demand.
   */
  boolean open() default false;

  /**
   * The tab's ROUTE KEY: a URL segment that opens it. Selecting the tab appends it to the page's
   * URL ({@code /vcns/7} → {@code /vcns/7/gateways}) as a new history entry, so back/forward walk
   * the tabs and a reload or a pasted link opens this one. Empty means the tab has no URL of its
   * own (it is still selectable, the URL just does not change).
   */
  String key() default "";

  /**
   * A feature flag that must be on for the tab to show ({@code "policy-simulator"}, or {@code
   * "!legacy"} for its negation), answered by the {@link io.mateu.uidl.interfaces.FeatureFlags}
   * beans. Empty means always shown. When the flags leave a single tab, its strip is not drawn —
   * the tab keeps its key and URL, so nothing moves when the flag flips back.
   */
  String show() default "";

  /**
   * When the tab's content is built: {@link Load#EAGER} (the default) with the page, or {@link
   * Load#ON_OPEN} the first time the tab is opened. A lazy tab's nested level (a field whose type
   * is a form of its own) is sent as an island loaded when shown; its values still travel with the
   * record, so a save never loses them, and the island's edits join the host's save. The advice for
   * tabs holding listings, matrices or calendars.
   */
  @Experimental("lazy tabs (since 3.0.23)")
  Load load() default Load.EAGER;

  /** When a tab's content is built. */
  enum Load {
    /** With the page (the default). */
    EAGER,
    /** The first time the tab is opened. */
    ON_OPEN
  }
}
