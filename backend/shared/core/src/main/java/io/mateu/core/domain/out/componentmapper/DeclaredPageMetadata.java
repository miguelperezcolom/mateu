package io.mateu.core.domain.out.componentmapper;

import io.mateu.uidl.annotations.PageWidthStyle;
import java.util.Objects;

/**
 * What a page class DECLARES about its own frame — {@code @Toc} and {@code @PageWidth} — for the
 * paths that build a page by hand instead of through {@link ReflectionPageMapper}: a crud's record
 * view / editor / creation form, an {@code EditableView}, a {@code FormViewModel}. Before 3.0.22
 * those dropped both, so {@code @Toc(false)} on a record opened from a listing row was ignored and
 * the index fell back to the auto heuristic. Each lookup takes the classes in priority order (the
 * record first, then the orchestrator that shows it) and answers the first declaration.
 */
public final class DeclaredPageMetadata {

  private DeclaredPageMetadata() {}

  /** The first {@code @Toc} declared among the given instances/classes; null = auto. */
  public static Boolean toc(Object... candidates) {
    for (var candidate : candidates) {
      if (candidate == null) continue;
      var toc = PageMetadataExtractor.getToc(candidate);
      if (toc != null) return toc;
    }
    return null;
  }

  /** The first page width declared ({@code @PageWidth} / supplier); null = the renderer decides. */
  public static PageWidthStyle pageWidth(Object... candidates) {
    for (var candidate : candidates) {
      if (candidate == null) continue;
      var width = PageMetadataExtractor.getPageWidth(candidate);
      if (width != null && !Objects.equals(width, PageWidthStyle.AUTO)) return width;
    }
    return null;
  }
}
