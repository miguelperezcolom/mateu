# yaml-layout-attributes

**Pins:** the layout members a definition-only page sets on its layouts — every one of them travels
as written. YAML case: no port code beyond the loader.

- `VerticalLayout` / `HorizontalLayout`: `padding`, `margin`, `spacingVariant`, `justification`,
  `verticalAlignment`, `wrap` and `flexGrows` — whose values are also appended, in order, to each
  child's `style` (`flex-grow: N;`, Java's `HorizontalLayoutMapper.applyFlowGrows`);
- `FormLayout`: `expandFields`, `itemLabelWidth`, `columnSpacing`, `itemRowSpacing`,
  `itemLabelSpacing`;
- `TabLayout` `orientation`/`variant`, a `Tab`'s `badge` and `lazy`;
- `Text` `variants` and `attributes`, and a YAML boolean read as text (`text: true` is `"true"`).

Found by the conformance matrix's backend contract diff: the Python port dropped all of these.
