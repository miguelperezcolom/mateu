# yaml-layout-attributes

**Pins:** the layout members a definition-only page sets on its layouts — every one of them travels
as written. YAML case: no port code beyond the loader.

- `VerticalLayout` / `HorizontalLayout`: `padding`, `margin`, `spacingVariant`, `justification`,
  `verticalAlignment`, `wrap` and `flexGrows` — whose values are also appended, in order, to each
  child's `style` (`flex-grow: N;`, Java's `HorizontalLayoutMapper.applyFlowGrows`);
- `FormLayout`: `expandFields`, `itemLabelWidth`, `columnSpacing`, `itemRowSpacing`,
  `itemLabelSpacing`;
- `TabLayout` `orientation`/`variant`, a `Tab`'s `badge` and `lazy`, and an EMPTY tab, whose panel
  still travels as an empty `Div` (`Children.orEmptySlot`);
- a `SplitLayout` with one pane: both panes travel, the missing one an empty `Div`;
- `Text` `variants` and `attributes`.

Found by the conformance matrix's backend contract diff: the Python port dropped all of these.
