---
title: Multi-unit search with alternatives
description: The call-centre screen — one request searched across every property, branch or store at once; each answers with what it can sell or, when it cannot, with alternatives to offer on the phone.
---

**Status:** ✅ Composed template — a request form, `@KPI` figures and one result card per unit, built in a `Callable<Component>`

## Intent

A caller asks *"two people, three nights from the 12th, somewhere on the coast?"*. The agent
needs one screen that searches **every unit at once**: every property, branch, store, clinic or
venue of the group. It should answer while the caller is still on the line:

- **who can sell it, and for how much**: one card per unit with its options, the total price and
  how many are left, warning when scarce;
- **who cannot, and what they could offer instead**: never a dead "not available", but
  *"arriving Wednesday works"* as a button that re-runs the search with that date;
- **what is already on hold** during this call, to read back before confirming.

Units that can sell come first. The header counts the units searched, how many can sell and how
many options are on hold.

![The multi-unit search in Vaadin: the request in one row, the figures in the header, properties that can sell first with their options, units left and Hold, then those that cannot with the dates they could offer](/images/docs/multi-unit-search/vaadin.png)

## Solution

:::note[Imports]
The samples leave out their `import` lines and compile with single-type imports. Some names exist
in two Mateu packages (the `@Menu` annotation and the `Menu` record, `@Button` and `Button`…), so
wildcard imports of both packages fail with "reference is ambiguous" — see
[Java imports](/reference/java-imports/).
:::

| Part of the template | How |
|---|---|
| The request in one row | the criteria fields under `@Section("Request")` with `@FormLayout(columns = 4)`; *Search* as the primary `@Toolbar` action |
| The figures | `@KPI int` fields, recomputed by every search |
| One card per unit | a `Callable<Component>` field (`@Colspan(4)`) building a `Card` per unit, the ones that can sell first |
| An option | a `HorizontalLayout` row: type, total, a `Badge` with units left (`warning` when 2 or fewer), and a *Hold* `Button` with `parameters(Map.of("property", …, "type", …))` |
| An alternative | a `Button` "Try arriving Wed 10 Mar" with `parameters(Map.of("arrival", …))`: its action sets the date and searches again |
| What's on hold | a `@ReadOnly List<String>` in its own section |

```java
@UI("/multi-unit-search-demo")
@Overline("Reservations")
@Title("Availability across properties")
@FormLayout(columns = 4)
public class MultiUnitSearch {

  @Section("Request") @NotNull LocalDate arrival = LocalDate.of(2027, 3, 12);
  @Section("Request") @Min(1) int nights = 3;
  @Section("Request") @Min(1) int guests = 2;

  @KPI @Label("Can sell") int canSell;

  @Section("Results")
  @Colspan(4)
  @Label("")
  Callable<Component> results = () -> VerticalLayout.builder().spacing(true).content(List.of(
      Card.builder()
          .title(new Text("Old Town Suites", TextContainer.h4))
          .content(HorizontalLayout.builder().spacing(true).content(List.of(
              new Text("Studio · sleeps 2"),
              new Text("€ 285 total"),
              Badge.builder().text("Last one").color("warning").build(),
              Button.builder().label("Hold").actionId("hold")
                  .parameters(Map.of("property", "OLD", "type", "STUDIO")).build()))
              .build())
          .build(),
      Card.builder()
          .title(new Text("Harbour Apartments", TextContainer.h4))
          .content(Button.builder().label("Try arriving Wed 10 Mar").actionId("tryDates")
              .parameters(Map.of("arrival", "2027-03-10")).build())
          .build()))
      .build();

  @Toolbar(buttonStyle = ButtonStyle.primary)
  public Object search() {
    // recompute the figures
    return this;
  }

  @Action
  public Object tryDates(HttpRequest httpRequest) {
    arrival = LocalDate.parse(String.valueOf(httpRequest.runActionRq().parameters().get("arrival")));
    return List.of(this, Message.success("Searching arrival " + arrival));
  }
}
```

The full demo has five properties in three areas and an area filter. Sold-out windows drive the
answers. Alternatives look up to three days either side, and the holds are listed for the call. It
is `MultiUnitSearch` in `demo-redwood-showcase`, route `/multi-unit-search-demo`.

### In YAML

The gallery page `tpl-multi-unit-search` is served by every backend: the request as a four-column
`FormLayout` and the results as `Card`s whose buttons carry `parameters`.

## Where it works

- **Vaadin**: the request in one row, full-width result cards with toned "left" badges, Hold and
  the alternatives re-running the search, and the holds listed at the end.
- **Redwood** (Java demo): the same request row, results, badges and buttons. The alternatives and
  Hold work.

![The Redwood demo after trying an alternative date: the coast property now sells](/images/docs/multi-unit-search/redwood.png)

**Known gaps** (`design/framework-design-backlog.md` §16.5):

- **Redwood, YAML page:** a `Form` with fields and result `Card`s draws the fields plus one button
  per distinct action, and the cards disappear. The Java demo, whose results come from a field,
  draws them.
- Redwood draws the cards without their outline.
- There is no **result card** component (a unit, its options as rows, its alternatives), so every
  screen of this kind builds the card by hand. There is no availability strip either: the days
  around the request with what is left each day, the usual way to show alternatives.
- The Python and .NET `Button` have no `size`, so the YAML page doesn't use it.
- A hold here is a line of text. Expiry countdowns and releasing holds when the call ends are left
  to the app.

## When to use it

Use it when one request must be answered by **many units** and the agent has to offer something
even when the first choice fails: a call centre, a central reservations office, store stock lookup,
appointment booking across clinics. For one unit over many days use the
[availability calendar](/ux-patterns/availability-calendar/); to search records rather than
availability use [search → results → row actions](/ux-patterns/search-results-row-actions/).

## Related

- [Availability and restrictions calendar](/ux-patterns/availability-calendar/)
- [Search → results → row actions](/ux-patterns/search-results-row-actions/)
