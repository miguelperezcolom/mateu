# lookup-column-search

**Pins (3.5):** the SEARCH of the `lookup-column` listing. Each row keeps the `@Lookup` field's id as
its value (`teamId: "t-2"`: selection, actions and editing are unchanged) and carries its label beside
it (`teamId-label: "Billing"`), resolved by the field's label supplier. Here that is the listing,
which implements `LookupLabelSupplier`, as a form's view does. A value the supplier has no label for
(`t-9` → null) gets no `-label` key, and the cell shows the id as before.
