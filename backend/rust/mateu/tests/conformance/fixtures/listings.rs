//! Lists: CRUDs, listings, matrices, subresources and routed tabs.

/// Not answered yet. A case is only ever taken out of here: one that passes and is still listed fails the run.
pub const KNOWN_GAPS: &[&str] = &["audit-history", "audit-history-dialog", "audit-history-search", "bar-cells", "bar-cells-search", "bulk-actions", "bulk-actions-listing", "bulk-actions-unlabeled", "bulk-bar-listing", "cell-icons-tones", "crud", "crud-edit", "crud-generated-edit", "crud-generated-new", "crud-grouped", "crud-hidden-constraints-edit", "crud-hidden-constraints-new", "crud-hidden-in", "crud-hidden-in-edit", "crud-hidden-in-new", "crud-nested-form", "crud-nested-form-action", "crud-new", "crud-search", "crud-view", "grid-layouts", "group-span", "hero-search-filters", "listing-column-options", "listing-columns", "listing-filters", "listing-frozen-columns", "listing-mapped-values", "listing-navigable", "lookup-column", "lookup-column-search", "matrix-editor", "matrix-editor-save", "matrix-layers", "matrix-layers-save", "matrix-layers-window", "matrix-selection", "matrix-selection-action", "matrix-selection-action-parameters", "matrix-spreadsheet", "page-back-link-chain", "page-back-link-chain-nested", "page-back-link-code-shell", "record-edit-in-place", "routed-tabs-crud-listing", "routed-tabs-crud-new", "routed-tabs-crud-search", "routed-tabs-deep-link", "routed-tabs-default-child", "routed-tabs-hidden-tab", "routed-tabs-key-in-url", "routed-tabs-keys", "routed-tabs-master", "routed-tabs-master-on-tab", "routed-tabs-segment-tab", "routed-tabs-tab", "subresource-inline-trap", "subresource-listing", "subresource-only", "subresource-page", "subresource-search", "summary-band", "view-toolbar-button"];

/// The request, with a real seal of this server where the corpus has `<seal>`.
pub fn sealed(_mateu: &mateu::Mateu, request: serde_json::Value) -> serde_json::Value {
    request
}

cases! {}
