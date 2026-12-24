package io.mateu.uidl.data;

import io.mateu.uidl.annotations.Experimental;
import io.mateu.uidl.fluent.Component;
import java.util.List;
import lombok.Builder;

/**
 * How a part of a page, or a column of a listing, loads AFTER the page: the page is shown without
 * it, the part shows a placeholder, then its content. It is filled either by a REST {@link
 * #source()} or by an {@link #action()} of the page.
 *
 * <pre>{@code
 * Load.source("incidents-of-today").into("incidents").part(card)
 * Load.action("loadKpis").into("open", "closed").part(metricCard)
 * GridColumn.builder().id("customerName").load(Load.source(customer)).build()
 * }</pre>
 *
 * <p>A source fills only what the page merely shows and what its user can edit; what is read-only
 * for the user is filled by an action, whose answer is the server's own.
 */
@Experimental("parts that load after the page (since 3.4)")
@Builder(toBuilder = true)
public record Load(
    RestDataSource source,
    /** The id of an action of the page: what it leaves in the state fills {@link #into()}. */
    String action,
    /** Where the value is in the source's answer (dot path); none = the whole answer. */
    String resultPath,
    /** The state keys it fills; none = the part's id. */
    List<String> into,
    /** {@code afterPaint} (none) or {@code shown}. */
    String on,
    /** {@code skeleton} (none), {@code spinner} or {@code none}. */
    String placeholder,
    /** How many lines, cards or rows the skeleton draws; none = by the part's shape. */
    Integer placeholderCount,
    /** The actions after whose success it loads again. */
    List<String> reloadAfter,
    /** Columns only, instead of {@code source}: one call per page. */
    LoadBatch batch) {

  public static final String AFTER_PAINT = "afterPaint";
  public static final String SHOWN = "shown";
  public static final String SKELETON = "skeleton";
  public static final String SPINNER = "spinner";
  public static final String NO_PLACEHOLDER = "none";

  /** Filled by the source of the REST catalogue named {@code ref}. */
  public static Load source(String ref) {
    return source(RestDataSource.ref(ref));
  }

  /** Filled by {@code source}. */
  public static Load source(RestDataSource source) {
    return builder().source(source).build();
  }

  /** Filled by the page's action {@code id}. */
  public static Load action(String id) {
    return builder().action(id).build();
  }

  /** A column filled by one call per page. */
  public static Load batch(LoadBatch batch) {
    return builder().batch(batch).build();
  }

  public Load into(String key, String... more) {
    var keys = new java.util.ArrayList<String>();
    keys.add(key);
    keys.addAll(List.of(more));
    return toBuilder().into(List.copyOf(keys)).build();
  }

  public Load resultPath(String path) {
    return toBuilder().resultPath(path).build();
  }

  public Load on(String when) {
    return toBuilder().on(when).build();
  }

  public Load placeholder(String kind) {
    return toBuilder().placeholder(kind).build();
  }

  public Load placeholder(String kind, int count) {
    return toBuilder().placeholder(kind).placeholderCount(count).build();
  }

  public Load reloadAfter(String action, String... more) {
    var ids = new java.util.ArrayList<String>();
    ids.add(action);
    ids.addAll(List.of(more));
    return toBuilder().reloadAfter(List.copyOf(ids)).build();
  }

  /** {@code component}, loaded after the page this way. */
  public Component part(Component component) {
    return new LoadedPart(null, component, this);
  }
}
