---
title: Field rules by scope
description: Make a field required, hidden or read-only per site, region or user — rules kept as data, the most specific scope winning.
---

**Status:** ✅ Implemented (3.4, experimental API)

## Intent

Declare a form once and let each **scope** — the whole company, a region, a store, a user — switch
its fields on and off without a deploy: "in Barcelona the tax id is required", "in Lisbon hide the
loyalty number", "the discount is read-only, except in Madrid".

## Problem

Annotations (`@NotEmpty`, `@Hidden`, `@ReadOnly`), the per-view suppliers (`RequiredSupplier`,
`VisibilitySupplier`, `ReadOnlySupplier`) and client rules all live in code. A chain of stores with
a store picker in the header ([`@AppContext`](/ux-patterns/app-context/)) needs per-store
switches an administrator changes as data, inherited down a chain and with the most specific scope
winning. Coding every combination into suppliers does not scale, and forgetting the server side of
a "required" switch lets a tampered request through.

## Solution

:::note[Imports]
The samples leave out their `import` lines and compile with single-type imports. Some names exist
in two Mateu packages (the `@Menu` annotation and the `Menu` record, `@Button` and `Button`…), so
wildcard imports of both packages fail with "reference is ambiguous" — see
[Java imports](/reference/java-imports/).
:::

Three pieces, none of them in the form:

1. **The form**, declared once as usual:

```java
public class StoreCustomer {

  @NotEmpty String name;

  String taxId;

  @NotEmpty String email;

  String loyaltyNumber;

  String discount = "0";

  @Button
  Message save() {
    return Message.success("Saved " + name);
  }
}
```

2. **The scope chain** of a request: opaque keys, most general first. Mateu does not know what a
   store or a region is, so the app says, with a `FieldRuleScopes` bean.
   `FieldRuleScopes.fromAppContext(httpRequest, "site")` builds the usual chain from the
   `@AppContext` values on the request plus the caller — `["global", "site:Barcelona",
   "user:ann"]`. With no bean the chain is `["global"]` (plus `user:<name>` when somebody is signed
   in).

3. **The store**: a `FieldOverrideStore` bean answers the overrides of one view for a chain. Each
   entry is a `FieldOverride(scope, fieldId, required, visible, readOnly)`; `null` means "this scope
   says nothing about it". `InMemoryFieldOverrideStore` is there for tests and samples; a real app
   reads its own table (scope, view, field, three nullable booleans).

```java
@Named
public class StoreFieldRules implements FieldOverrideStore, FieldRuleScopes {

  static final InMemoryFieldOverrideStore RULES =
      new InMemoryFieldOverrideStore()
          .readOnly(GLOBAL, "StoreCustomer", "discount", true)
          .readOnly("site:Madrid", "StoreCustomer", "discount", false)
          .required("site:Barcelona", "StoreCustomer", "taxId", true)
          .visible("site:Lisbon", "StoreCustomer", "loyaltyNumber", false)
          .required("site:Lisbon", "StoreCustomer", "email", false);

  @Override
  public List<FieldOverride> overrides(String viewId, List<String> scopeChain) {
    return RULES.overrides(viewId, scopeChain);
  }

  @Override
  public List<String> scopeChain(HttpRequest httpRequest) {
    return FieldRuleScopes.fromAppContext(httpRequest, "site");
  }
}
```

The view id is the **simple name of the form's class** (`StoreCustomer`) and the field id its
name. Picking another store in the header reloads the screen, and the fields follow.

### Precedence

- **Per attribute, the most specific scope wins**: the region hides a field, the store shows it
  again; the store makes it required while the region's "hidden" still applies to another field.
  Scopes outside the request's chain are ignored.
- **An override wins over the declaration, both ways.** `required = false` relaxes `@NotNull` /
  `@NotEmpty` / `@NotBlank` and a `RequiredSupplier`; `visible = true` shows a `@Hidden` field (or
  one a `VisibilitySupplier` hides); `readOnly = false` unlocks `@ReadOnly` / a `ReadOnlySupplier`.
- **Never lifted**: access rules (`@EyesOnly`, `@ReadOnlyUnless`, `@DisabledUnless`, `@Audience`),
  a read-only view, `@GeneratedValue`, the record's id, `@Version`, `@PlainText`, fields that never
  travel. Range constraints (`@Size`, `@Min`, `@Pattern`…) keep applying to a value.

### What Mateu does with an override

| | on render | client | server |
|---|---|---|---|
| `required = true` | asterisk | the `Cannot be empty` check `@NotEmpty` gives | refuses an empty value on a validating action or save |
| `required = false` | no asterisk | no required check | accepts an empty value |
| `visible = false` | the field leaves the form | — | a posted value is not written |
| `readOnly = true` | rendered read-only | — | a posted value is not written (a plain form keeps the field's own value, a CRUD save the stored one) |

When the view's own client rules (`@Rule`, `RuleSupplier`, `@Hidden("expression")`) also drive the
`required` or `hidden` of an overridden field, Mateu appends a rule pinning the override at the end,
so the dynamic rule cannot flip it back in the browser. Nothing new travels on the wire: the
overrides are the `required` / `readOnly` flags, the validations and the rules every renderer
already handles.

The store is asked **once per view per request** and the answer is kept for that request only —
an administrator's change applies on the next round trip. Cache inside the store if it is slow (the
call carries the whole chain: `(viewId, scopeChain)` is a good key).

## Other backends

| | Java | .NET | Python | TypeScript |
|---|---|---|---|---|
| store | `FieldOverrideStore` bean | `IFieldOverrideStore` class | `FieldOverrideStore` subclass | `FieldOverrideStore` subclass |
| chain | `FieldRuleScopes.scopeChain(HttpRequest)` | `IFieldRuleScopes.ScopeChain(appState, user)` | `FieldRuleScopes.scope_chain(app_state, user)` | `FieldRuleScopes.scopeChain(appState, user)` |
| entry | `FieldOverride` record | `FieldOverride` record | `FieldOverride` dataclass | `FieldOverride` |
| in memory | `InMemoryFieldOverrideStore` | `InMemoryFieldOverrideStore` | `InMemoryFieldOverrideStore` | `InMemoryFieldOverrideStore` |

The ports' suppliers take no request object, so their chain receives what matters here: the app
state (the `@AppContext` values) and the caller's name. They are found like the other SPIs of each
port (among the scanned / registered classes). The conformance case `field-rules-by-scope` pins the
same wire in the four backends.

## Known limits

- Only the top-level fields of a form or a CRUD editor are overridden; the fields of a nested
  `@Inline` form, a sub-form card and the cells of a grid edited in place are not (yet).
- Two form classes with the same simple name share their overrides.
- No admin screen ships to edit the rules; the resolver already knows which scope each answer came
  from, for the "overridden here" marker such a screen would show.

## See also

- [Application context selector](/ux-patterns/app-context/) — where the site comes from.
- [Audience projection](/ux-patterns/audience-projection/) — one model, projected per persona.
- [Validation](/java-user-manual/concepts/validation/) — the declared constraints this overrides.
