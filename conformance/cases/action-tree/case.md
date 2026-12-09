# action-tree

**Pins:** hierarchical actions (design/backoffice-components.md §B, implementation contract) authored
fluently, in a page toolbar and in content: a group whose items nest a second group (a submenu), a
named section (`ActionSection` → `section` on each of its items), a separator (`MenuSeparator` →
`separatorBefore` on the next item), `enabledWhen` + `disabledReason`, `visibleWhen`, `confirm`, and a
split button whose secondary item carries a section.

Fixture `/conformance/action-tree` — a `ComponentTreeSupplier` answering a `Form` titled `Orders`:

- toolbar:
  1. a group labelled `Documents` (no primary) whose items are, in order:
     - `Invoice` → `invoice`, `enabledWhen: state.status == 'OPEN'`, `disabledReason: Only open orders can be invoiced`;
     - a group labelled `Print` with `Labels` → `printLabels` and `Delivery note` → `printNote`;
     - a section `Export` with `CSV` → `exportCsv` and `PDF` → `exportPdf` (`confirm: Export ${state.code} as PDF?`);
     - a separator;
     - `Archive` → `archive`, `visibleWhen: appState.role === 'admin'`;
  2. `Delete` → `delete`, `enabledWhen: selectionCount >= 1`, `disabledReason: Select at least one row`,
     `confirm: Delete ${selectionCount} rows?`.
- content: a split button — primary `Save` → `save`, other `Save and close` → `saveAndClose` in section `Close`.

The page has action methods `invoice`, `printLabels`, `printNote`, `exportCsv`, `exportPdf`, `archive`,
`delete`, `save`, `saveAndClose`, each answering a message with its own name (used by
`action-tree-refused`).
