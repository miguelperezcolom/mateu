# field-rules-by-scope

Pins FIELD RULES BY SCOPE (`design/field-rules-by-scope.md`): a field override store answers
required / visible / read-only per field of a view for the request's scope chain, and the answer
wins over the declaration. The fixture `FieldRulesByScopeForm` declares its fields once; the
store `ConformanceFieldRules` holds every rule in the `global` scope (the default chain of a
request when the app supplies no scopes) and answers only for the view id `FieldRulesByScopeForm`
(the simple class name — the same in every backend):

- `taxId` (undeclared) becomes required: `required: true` on the field AND the `Cannot be empty`
  validation `@NotEmpty` would produce;
- `email` (`@NotEmpty`) becomes optional: no `required`, no validation;
- `loyaltyNumber` is hidden: it leaves the layout (and the client may not write it);
- `code` (`@ReadOnly`) becomes editable, `discount` read-only;
- `internalNote` (`@Hidden`) is shown.

No wire member is new: overrides travel as the flags that exist. Java's SPI is `FieldOverrideStore`
(+ `FieldRuleScopes` for the chain, `FieldOverride` the entry); .NET `IFieldOverrideStore` /
`IFieldRuleScopes`, Python and TypeScript `FieldOverrideStore` / `FieldRuleScopes` subclasses.
Scope precedence (the most specific scope wins, per attribute), the server-side required check and
the write lock are pinned by each backend's own tests (`FieldRulesByScopeSyncTest` in Java).
