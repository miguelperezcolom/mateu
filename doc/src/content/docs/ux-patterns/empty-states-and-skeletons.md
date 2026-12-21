---
title: Empty states & skeletons
description: Friendly placeholders for "nothing here yet" and shimmering loaders while content arrives.
---

**Status:** ✅ Implemented

## Intent

Never show the user a blank void: when a collection has no rows yet, explain why and offer the next step; while content is loading, show its shape instead of a spinner.

## Empty states

:::note[Imports]
The samples leave out their `import` lines and compile with single-type imports. Some names exist
in two Mateu packages (the `@Menu` annotation and the `Menu` record, `@Button` and `Button`…), so
wildcard imports of both packages fail with "reference is ambiguous" — see
[Java imports](/reference/java-imports/).
:::

Listings and grids render a friendly empty-state block automatically when they have no rows — set `emptyStateMessage` on the fluent `Listing` (or leave the default). For custom screens, use the `EmptyState` component:

```java
@Section("Bookings")
Component empty = EmptyState.builder()
        .icon("📭")
        .title("No bookings yet")
        .description("When you create a booking it will show up here.")
        .actionId("createBooking")
        .actionLabel("Create your first booking")
        .build();

@Action
Object createBooking() { return URI.create("/bookings/new"); }
```

The call-to-action dispatches the standard action mechanism — same contract as buttons and metric cards.
On the Redwood renderer the block is Spectra's `oj-sp-empty-state` and the call to action is the
component's own primary action (Spectra draws it as a small outlined button under the texts).

A listing tells an **empty store** from a **search with no hits**. With a search text or a filter set
and no rows, it says «Nothing matches your search or filters.» and offers **Clear search and filters**,
which drops every condition and searches again; with none set it keeps its empty text. Your own
`emptyStateMessage` wins in both cases, and the way to clear stays.

## Skeletons

`Skeleton` renders a shimmering placeholder that mimics the shape of the loading content. Variants: `text` (lines), `card` (a tile), `grid` (table rows), `form` (label + field pairs); `count` repeats the shape.

```java
Component loading = new HorizontalLayout(
        Skeleton.builder().variant(SkeletonVariant.form).count(3).build(),
        Skeleton.builder().variant(SkeletonVariant.grid).count(5).build());
```

![Empty states and skeletons](/images/docs/empty-states/empty-skeleton-demo.png)

Use skeletons in place of content that arrives late — e.g. as the initial value of a component field that an `OnLoad` action replaces (`return new State(this)` with the real component once loaded).

## When to use it

Show an **empty state** whenever "no results" is a normal situation (fresh accounts, filtered lists) — always say what the user can do next. Show a **skeleton** when you know content is coming and its shape matters; keep the built-in loader overlay for short, unpredictable waits.

**See it live in the Explorer:** [Notices, callouts & empty states](https://explorer.mateu.io/components/display/notices) · [Skeleton while a route loads](https://explorer.mateu.io/behaviour/resilience-a11y/skeleton-loading)
