# yaml-form-field-attributes

**Pins:** what a definition-only page's form, fields, buttons and listing columns carry — every
member as written — and the state its route seeds. YAML case: no port code beyond the loader.

- `FormField`: `description`, `autofocus`, `initialValue`, `step`, `stepButtonsVisible`,
  `colspan`, `style` (in the metadata too), `attributes`, `link`, `fieldActions`, a grid field's
  `columns`, rich options (description, icon) and tree options (children); a multilingual field gets
  its `languages` attribute;
- `Button` `iconOnLeft`/`iconOnRight`, in the content and in the toolbar;
- the `Form`'s `header`, `footer` and `avatar` (drawn 4rem square: Java's `FormMapper` addStyle);
- a `Listing`'s columns: `frozen`, `valueLabels`, and the default alignment (numbers at the end,
  booleans centred: Java's `GridColumnMapper.getAlignment`);
- the route's `state:` seeds the page as is — a money / date-range value stays one nested map, never
  repeated under `<field>-<key>` (that flattening is a class view's nested objects only).
