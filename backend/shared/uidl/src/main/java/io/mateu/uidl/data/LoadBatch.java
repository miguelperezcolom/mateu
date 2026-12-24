package io.mateu.uidl.data;

import io.mateu.uidl.annotations.Experimental;
import lombok.Builder;

/**
 * One call per page of a listing that fills a column ({@link Load#batch()}): {@code ${ids}} in the
 * source's templates is the page's distinct values of the row's {@code rowKey}, and each item of
 * the answer belongs to the rows whose value equals its {@code key}.
 */
@Experimental("parts that load after the page (since 3.4)")
@Builder(toBuilder = true)
public record LoadBatch(
    /** The endpoint, a GET that reads {@code ${ids}}. */
    RestDataSource source,
    /** The field of the answer's items the rows are matched by. */
    String key,
    /** The field of the row (dot path) whose values go into {@code ${ids}}; none = {@code key}. */
    String rowKey,
    /** Where the list is in the answer (dot path); none = the answer is the list. */
    String itemsPath,
    /** Where the cell's value is in an item (dot path); none = the whole item. */
    String valuePath) {}
