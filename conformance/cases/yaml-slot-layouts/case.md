# yaml-slot-layouts

**Pins:** the wire of the YAML components Java's mappers reshape, as a definition-only page serves
them (found by the conformance matrix's backend contract diff, conformance/matrix):

- a SLOT travels as a CHILD, never in metadata: `Container`/`FullWidth`/`Scroller` (`content`),
  `SplitLayout` (`master`, `detail`), `MasterDetailLayout`, `AccordionLayout` (its `panels`, each
  panel's `content`), `BoardLayout` (`rows` → items → `content`), `Tab` (`content`), `ConfirmDialog`
  (`content`); an absent slot of a fixed-slot layout is an empty `Div` (Java's `Children.orEmptySlot`).
  (A MasterDetailLayout WITHOUT a master is left out: Java sends a `null` child for it, which the
  ports do not copy — an open question, not a pinned behaviour);
- a `KPI` on its own travels as a `Stat` (`label` + `value`);
- the members whose zero/default Java always sends: `Details.opened` (false), `CarouselLayout.duration`
  (0), `Skeleton.variant` (text), `ConfirmDialog.openedCondition` (its `confirmText` is declared: Java's default is changing);
- a `VirtualList`'s page as Java's `DataPageDto`: `content` (components without the ClientSide
  discriminator) and `totalElements`;
- `flexGrows` appended to the children's styles; `VerticalLayout.hiddenOverflow` becomes `overflow: hidden;` in its style;
- an `Icon`'s IconKey name as its icon (`Invoice` → `vaadin:invoice`, `Chart3d` → `vaadin:chart-3d`);
- a definition's seeded state travels as authored: a nested map is NOT repeated flattened under
  `<field>-<key>` (that is a view model's nested form).

**Status:** PENDING — `expected.json` was generated from Java (`WireConformanceTest`, with the case
in its `CASES` and `-Dconformance.write=true`), but the case is not in `conformance/cases` yet: the
.NET and Python ports answer this page with the error boundary today. Only the TypeScript port runs
it (`backend/typescript/test/yamlPendingConformance.test.ts`). Promote it to the corpus, wired in
every runner, with their parity fixes.
