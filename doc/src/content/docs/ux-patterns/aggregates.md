---
title: Totals & row grouping
description: Aggregate listing columns over the whole filtered set — totals footer, and group subtotal rows with @GroupBy.
---

**Status:** ✅ Implemented

## Intent

Operational listings are also **reports**: the user filtering June's invoices wants the month's
total, not just the rows; a sales listing reads better grouped by region with a subtotal per
group. Without first-class support, developers export to Excel just to sum a column.

## Solution

:::note[Imports]
The samples leave out their `import` lines and compile with single-type imports. Some names exist
in two Mateu packages (the `@Menu` annotation and the `Menu` record, `@Button` and `Button`…), so
wildcard imports of both packages fail with "reference is ambiguous" — see
[Java imports](/reference/java-imports/).
:::

Annotate the row class:

```java
public class Sale implements Identifiable {
    String id;
    @GroupBy String region;                          // group subtotal rows per region
    String product;
    @Aggregate(AggregateFunction.sum) double amount; // totals footer + per-group subtotal
    @Aggregate(AggregateFunction.count) String invoice;

    @Override public String id() { return id; }
}
```

- **`@Aggregate(sum|avg|min|max|count)`** on a column shows a **totals footer** under the listing
  with the value computed over the **whole filtered result set** — not just the visible page.
  `count` counts non-null values.
- **`@GroupBy`** on one column groups the rows: it becomes the implicit primary sort (your own
  sort still applies within each group), and a **group subtotal row** renders whenever the value
  changes — group value, row count, and each aggregated column's per-group value.
- Filtering and searching recompute everything over the filtered set only.

- In a **list field of a record**, `@Aggregate` totals the rows of the field. The browser adds them
  up, because the record already holds every row; there are no groups.

## Pushing the aggregation to the database

The default computation runs in memory over `findAll()` — the same cost class as the default
`CrudStore.find`. A store backed by a database overrides **one method** and runs a
single aggregate query instead:

```java
@Override
public ListingSummaries summaries(String searchText, Sale filters,
        List<FilterCriterion> criteria,
        Map<String, AggregateFunction> aggregates, String groupByField) {
    // SELECT region, count(*), sum(amount) … GROUP BY region  (+ one ungrouped row for totals)
    return new ListingSummaries(totals, groups);
}
```

Declarative `Listing<Row>` classes own their `search(...)`, so they attach the numbers
themselves: `ListingData.of(rows).withAggregates(totals).withGroups(groups)` — the `@Aggregate`
and `@GroupBy` marks on the row class drive the rendering either way.

## A summary band per key — `@Summary`

A footer total over mixed currencies means nothing. `@Summary(by = "currency")` on the row class
draws an always-visible **band above the grid** (`position = SummaryPosition.BOTTOM` puts it under
it) with **one line per distinct value** of `by`, each holding the `@Aggregate` columns:

```java
@Summary(by = "currency")
public record Payment(String ref, String currency,
    @Stereotype(FieldStereotype.money) @Aggregate(AggregateFunction.sum) double amount,
    @Aggregate(AggregateFunction.count) String invoice) {}
```

```
EUR   Amount 12.50 · Invoice 2
USD   Amount 4.00  · Invoice 0
```

The band travels with every search answer (`summary.lines`), so it **follows the filters**. An
`AutoCrud` computes it over the whole filtered set through `CrudStore.summaries` (one extra grouping,
pushed to the database when the store overrides `summaries`); a declarative `Listing` either returns
its own (`ListingData.withSummary(...)`) or lets Mateu compute it from the rows it returned. Without
`by` the band is a single unlabelled totals line. .NET `[Summary(By, Position)]`, Python
`@summary(by=, position=)`, TypeScript `@summary({ by, position })`. Conformance case `summary-band`.

## Wire

Column metadata carries `aggregate`; the crud metadata carries `groupBy`; each search result
carries `aggregates` (totals), `groups` (`value`, `count`, per-group `aggregates`) and, with
`@Summary`, `summary` (`lines[{label, values[{label, value, dataType}]}]`; the crud metadata's
`summaryPosition` is `"bottom"` or absent). Same
contract from the Java, .NET and Python servers, rendered by every design system.

## Related

- [Filters & Listing](/ux-patterns/filters-and-listing/) — the filters the totals respect
- [Cell icons, tones and parent rows](/ux-patterns/listing-cells/) — `@GroupBy(display = SPAN)`
- [Saved views](/ux-patterns/saved-views/) — name the slice you keep totalling

**See it live in the Explorer:** [Totals and grouping](https://explorer.mateu.io/behaviour/listings/totals-grouping)
