# yaml-display-components

**Pins:** display components a definition-only page names that the ports did not build, or built
with the code API's defaults instead of the record's. YAML case: no port code beyond the loader.

- `KPI` travels as a `Stat` (label + value, its style kept: Java's `KPIMapper`);
- `AccordionLayout` with its panels as `AccordionPanel` children (an empty panel's content an empty
  `Div`), `FormSection` (its content as children) and `Div`;
- `Icon` with an `IconKey` constant (`Invoice` → `vaadin:invoice`, `ChevronDown` →
  `vaadin:chevron-down`, `None` → no icon);
- the record defaults of a definition: a `ProgressBar` with no `max` (0), a `Dialog` with no
  `closeButtonOnHeader` (false), a `MasterDetailLayout` with no `orientation` (none);
- an `Element`'s `on:` map (YAML 1.2 booleans: `on` is a key, not `true`);
- a `Directory`'s links keep their `route` (the `path` stays the camelCased label) and a
  `MenuSeparator` is a separator entry;
- a `Grid` and a `VirtualList` authored with their `page:` (a VirtualList's rows are components).
