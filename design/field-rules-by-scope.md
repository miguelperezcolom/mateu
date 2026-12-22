# Field rules by scope — required / visible / read-only overrides per scope (3.4)

Status: implemented on `feat/scope-rules`. New API is `@Experimental("field rules by scope (since 3.4)")`.

## Problem

A field's requiredness, visibility and editability are decided in code today: annotations
(`@NotNull`/`@NotEmpty`/`@NotBlank`, `@Hidden`, `@ReadOnly`…), per-view suppliers
(`RequiredSupplier`, `VisibilitySupplier`, `ReadOnlySupplier`) and client rules (`@Rule`,
`RuleSupplier`). None of them is data: `RuleSupplier.rules()` takes no request, and
`FeatureFlags` only answers the `show` of a tab. A multi-site business app — a chain of stores
with a site picker in the header (`@AppContext`) — needs switches an administrator changes
without a deploy:

- in site `BCN` the customer's `taxId` is required;
- in region `NORTH` hide `loyaltyNumber`;
- for user `ann` make `discount` read-only;

inherited down a chain (global → region → site → user), the most specific scope winning.

## The scope chain

A list of opaque scope keys, most general first: `["global", "region:NORTH", "site:BCN",
"user:ann"]`. Mateu does not know what a region or a site is, so the **app** supplies the chain:

```java
public interface FieldRuleScopes {               // io.mateu.uidl.interfaces
  List<String> scopeChain(HttpRequest httpRequest);
}
```

`FieldRuleScopes.fromAppContext(httpRequest, "region", "site")` builds the usual chain from the
`@AppContext` values on the request plus the caller (`global`, `region:<v>`, `site:<v>`,
`user:<principal name>`; a context with no value is left out). With no `FieldRuleScopes` bean the
chain is `["global"]` plus `user:<name>` when the host authenticated somebody. Several beans: the
first one answering a non-empty list wins.

## The store

```java
public interface FieldOverrideStore {            // io.mateu.uidl.interfaces
  List<FieldOverride> overrides(String viewId, List<String> scopeChain);
}

public record FieldOverride(                     // io.mateu.uidl.data
    String scope, String fieldId, Boolean required, Boolean visible, Boolean readOnly) {}
```

- `viewId` is the simple name of the form's class (`Customer`) — the same string in every port
  (Java/.NET type name, Python `__name__`, TS class name). `fieldId` is the field's name.
- `null` = "this scope says nothing about it": each attribute is inherited **independently** (the
  region hides `loyaltyNumber`, the site makes it required — both apply).
- One call per view per request; the store returns every entry of the chain's scopes for that view
  and Mateu merges them: per field and per attribute, the entry whose scope comes **latest in the
  chain** wins. Entries for scopes outside the chain are ignored.
- **No-op by default**: no bean, no overrides (and no cost beyond one bean lookup, remembered).
- `InMemoryFieldOverrideStore` (`io.mateu.core.infra.fieldrules`) for tests and samples:
  `required(scope, viewId, fieldId, boolean)`, `visible(…)`, `readOnly(…)`, `clear(…)`, thread-safe.
  A real app backs the SPI with its own table (scope, view, field, three nullable booleans).

Label / default value / options overrides are out of scope for now (the record can grow
attributes later without breaking the SPI: it is the store's answer, not the app's input).

## Precedence

The declaration is the baseline; an override **wins** over it, both ways:

| attribute | `true` | `false` |
|---|---|---|
| `required` | required, like `@NotEmpty` (asterisk, client validation, server check) | optional: the field's `@NotNull`/`@NotEmpty`/`@NotBlank` and `RequiredSupplier` are not enforced |
| `visible` | shown although `@Hidden` / `@Hidden("expr")` / `VisibilitySupplier` hide it | not rendered at all |
| `readOnly` | rendered read-only | editable although `@ReadOnly` / `ReadOnlySupplier` lock it |

What an override never lifts — it is security or plumbing, not configuration: `@EyesOnly`,
`@ReadOnlyUnless`, `@DisabledUnless`, `@Audience`, a view-level `@ReadOnly`, `@GeneratedValue`,
the technical id, `@Version`, `@PlainText`, a field that never travels (`transient`,
`@JsonIgnore`), the read-only view of a CRUD. The other range constraints (`@Size`, `@Min`, a
`@Pattern`…) keep applying whenever the field has a value.

## Where it is applied (Java, `backend/shared/core`)

One internal resolver, `FieldRuleOverrides`, asked at the chokepoints the per-view suppliers
already use, so every path agrees:

- **Render** — `FormFieldFilter` (visibility), `FieldMetadataExtractor.isRequired` (the
  `required` flag), `PageFormBuilder.isReadOnly` / `isEditable` (read-only flag, and whether a
  constraint is sent at all).
- **Client validations** — `ValidationMapper`: an override-required field gets the same
  "Cannot be empty" validation `@NotEmpty` produces; an override-optional field loses its
  required validations; an override-visible field's validations are no longer relaxed by its
  `@Hidden("expr")`.
- **Client rules** — when a view's own rules (`@Rule`, `RuleSupplier`, `@Hidden("expr")`) also
  drive the `required` or `hidden` attribute of an overridden field, Mateu appends a rule pinning
  the override at the END of the list, so the dynamic rule cannot flip it back on the client
  (`SetDataValue`, expression `true`/`false`). With no competing rule nothing is added: the wire
  stays as it is.
- **Server validation** — `ServerConstraintCheck` checks exactly what the client checks: the
  required override is enforced on every validating action and save ("Tax id: Cannot be empty"),
  an override-optional field is not refused.
- **Writes** — a field the override hides or makes read-only is not client-writable: the
  instance factory drops it from the posted state (like `@ReadOnlyUnless`: a plain form keeps the
  field's own value), and a CRUD save keeps the stored value (`ClientWritableFields`). An
  override-visible / override-editable `@Hidden` / `@ReadOnly` field becomes writable — it is an
  input now.

Scope: the top-level fields of a form or a CRUD editor. Nested `@Inline` forms, sub-form cards and
the cells of a grid edited in place are not overridden in this version (their `viewId` would be
the nested class; documented as a known limit).

## Caching

Per request: the resolved chain and the merged map per `viewId` are kept in a request attribute,
so a render that asks about 40 fields calls the store once. Across requests Mateu caches nothing —
an admin change applies on the next request; a store backed by a database caches as it sees fit
(the call carries the whole chain, so a key `(viewId, chain)` works).

## "Overridden here" marker (deferred)

A future admin UI (a composer to edit overrides per scope, showing which scope a value came from)
needs the winning scope per attribute. The resolver already computes it; it is not on the wire and
no composer UI ships in this PR.

## Wire impact

None. Overrides surface through flags that exist (`FormField.required`, `readOnly`, a field
absent from the form, `ValidationDto`, `RuleDto`). No schema, catalogue or renderer change; the
renderers' existing handling of `required`/`readOnly`, validations and `SetDataValue` rules on
`required`/`hidden` is what makes a site switch visible (Vaadin's Lit lib and Redwood both read
`data['<field>.required']` and `.hidden`).

## Ports

Mirrored in .NET (`IFieldRuleScopes`, `IFieldOverrideStore`, `FieldOverride`,
`InMemoryFieldOverrideStore`), Python (`FieldRuleScopes`, `FieldOverrideStore`, `FieldOverride`,
`InMemoryFieldOverrideStore`) and TypeScript (same names). The ports' suppliers take no
`HttpRequest`, so their chain receives what the request carries that matters here: the app state
(the `@AppContext` values) and the caller's name. Registered like the other SPIs of each port
(found among the scanned / registered classes, or set on the registry). The ports apply the
overrides on render (required / read-only / hidden) and enforce required and the write lock on the
server where they have the matching chokepoint; what a port does not cover is listed in the user
manual page's "Known differences".

## Risks

- **Locking a field the app relies on.** Hiding or freezing a field through data can break a save
  the code expected to fill it in — by design the code remains responsible for required data it
  cannot do without (`@NotNull` stays the safe baseline only if nobody relaxes it). Relaxing is
  explicit (`required=false`).
- **`viewId` collisions** — two form classes with the same simple name share overrides. Rename one,
  or let the store key on something richer later (an optional `@ViewId` is a cheap addition).
- **Stale screens** — the override is read on render; a screen open while an admin changes it
  updates on its next round trip (the server check is always current).
- **Cost** — one store call per view per request; a slow store slows every form. Cache in the
  store.
