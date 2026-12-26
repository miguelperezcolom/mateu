package io.mateu.dtos;

import com.fasterxml.jackson.annotation.JsonInclude;
import java.util.List;

/**
 * A part that loads after the page (Mateu 3.5): on a component ({@link
 * ClientSideComponentDto#load}) or a listing column ({@link GridColumnDto#load}). The page is shown
 * without it; the part shows a placeholder, then its content. Exactly one of {@code source} and
 * {@code action}; a column takes {@code source} (and {@code batch}), never {@code action}, {@code
 * into} or {@code resultPath}. The rules every renderer follows are libs/mateu's deferredParts.ts,
 * pinned by conformance/client/deferred-parts.json. A renderer older than 3.5 ignores it and draws
 * the part empty: nothing is requested that the author did not ask for.
 */
@JsonInclude(JsonInclude.Include.NON_NULL)
public record LoadDto(
    /* a REST source (catalogue ref or inline), direct or proxied */
    RestDataSourceDto source,
    /* a server action of the page's view model; its answer's state fills the into keys */
    String action,
    /* where the value is in a source's answer (dot path); parts only */
    String resultPath,
    /* the state keys the answer fills; null = the part's id; parts only */
    List<String> into,
    /* afterPaint (null = default) or shown */
    String on,
    /* skeleton (null = default), spinner or none */
    String placeholder,
    /* how many lines / cards / rows the skeleton draws; null = by shape */
    Integer placeholderCount,
    /* action ids after whose success the part loads again */
    List<String> reloadAfter,
    /* columns only: one call per page */
    LoadBatchDto batch,
    /* written by the server for a proxied source: its reads as row.<path> / state.<path> */
    List<String> reads) {

  /**
   * A column's batch call: {@code ${ids}} is the page's distinct values of the row's {@code rowKey}
   * (default {@code key}); answer items are matched by their {@code key}.
   */
  @JsonInclude(JsonInclude.Include.NON_NULL)
  public record LoadBatchDto(
      RestDataSourceDto source, String key, String rowKey, String itemsPath, String valuePath) {}
}
