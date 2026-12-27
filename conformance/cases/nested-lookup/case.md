# nested-lookup

A page with a nested data object (`supplier`) that has a `@Lookup` field (`city`) and holds another one
(`address`) with a `@Lookup` of its own (`town`).

What it pins:

- each lookup asks for its options under its whole id: `search-supplier-city`,
  `search-supplier-address-town`;
- the page DECLARES those actions, at any depth, right after its nested forms' own
  (`nested-form-action-supplier-…`): the web client only sends what the page declares.
