---
title: Audience projection
description: One declared model, projected per audience — staff vs client views of the same screen without duplicating it.
---

**Status:** ✅ Implemented

## Intent

The same screen often serves several personas: the front-desk agent needs the internal notes and the folio balance; the guest doing self check-in should see a welcome message and nothing operational. Duplicating the screen per persona forks the model and the two copies drift. Declare **one model** and mark which elements belong to which **audience**; a header switch projects the model per persona.

## Solution

Two pieces:

:::note[Imports]
The samples leave out their `import` lines and compile with single-type imports. Some names exist
in two Mateu packages (the `@Menu` annotation and the `Menu` record, `@Button` and `Button`…), so
wildcard imports of both packages fail with "reference is ambiguous" — see
[Java imports](/reference/java-imports/).
:::

1. **The switch** — an [`@AppContext`](/ux-patterns/app-context/) field named exactly `audience` on the app class. It renders as a selector on the app header and its value travels with every request. An enum gives you the options for free (constants travel as their `name()`):

```java
@UI("")
public class BackofficeApp {

    enum Modo { Staff, Cliente }

    @AppContext(label = "Modo")
    Modo audience;

    // ... @Menu entries ...
}
```

2. **The marks** — `@Audience({"..."})` on any form field, `@Button`/`@Toolbar` action method or `@Menu` entry. The values are matched (case-sensitively) against the current `audience` app-context value:

```java
@UI("/checkin")
public class CheckIn {

    String bookingCode;                 // every audience

    @Audience("Cliente")
    @PlainText @Multiline
    String welcome = "¡Bienvenido!";    // only in the guest projection

    @Audience("Staff")
    @Multiline
    String internalNotes;               // only in the staff projection

    @Audience("Staff")
    @Stereotype(FieldStereotype.money)
    BigDecimal folioBalance;

    @Audience("Staff")
    @Toolbar
    public Message audit() { ... }      // the button disappears for guests
}
```

An element may declare several audiences: `@Audience({"Staff", "Manager"})`.

## The unset → everything rule

When **no audience is selected** (the selector is empty), **everything is visible**: no projection is active, so the developer — or a supervisor — sees the full model. Selecting an audience activates the projection: elements marked for *another* audience disappear; unmarked elements always stay.

| Current audience | Unmarked element | `@Audience("Staff")` element |
|---|---|---|
| *(unset)* | shown | shown |
| `Staff` | shown | shown |
| `Cliente` | shown | **hidden** |

## Not access control

:::caution[This is a UX projection, not security]
`@Audience` decides what is **rendered**, driven by a client-side selector any user can change (or clear — which reveals everything). To choose what is shown by who the user is, use the identity annotations: [`@EyesOnly`](/reference/key-annotations/), `@ReadOnlyUnless`, `@DisabledUnless`. The two compose: `@EyesOnly(roles = "staff") @Audience("Staff")` shows the element only to staff, in the staff projection. Sensitive data is protected in your use case, which decides what each person may do and see: [What Mateu secures and what your application secures](/deploy/who-secures-what/).
:::

## Where it applies

- **Form fields** (including inline subforms and listing columns that go through the standard field filter).
- **Action methods** — `@Button` and `@Toolbar` buttons are dropped from the page when their audience doesn't match.
- **Menu entries** — `@Menu` fields and methods of the app class.

The annotation is composable (semantic annotations can embed it), and the same behaviour ships in the C# (`[Audience("staff")]`) and Python (`Audience("staff")` marker / `@audience(...)` method decorator) backends.

## When to use it

Use it whenever one screen serves several personas whose *relevance* differs but whose *rights* don't have to (kiosk vs desk mode, agent vs customer view, novice vs expert density). Pair it with [`@AppContext`](/ux-patterns/app-context/) for the switch and with the security annotations when visibility must actually be enforced. Demo: `/audience-demo` (switch the "Modo" selector between Staff and Cliente).
