//! Wizards, archetypes, templates and the pages written in YAML.

/// Not answered yet. A case is only ever taken out of here: one that passes and is still listed fails the run.
pub const KNOWN_GAPS: &[&str] = &["app-page-width", "app-source-no-such-role", "app-source-proxied", "collection-detail", "collection-detail-tree", "collection-detail-tree-view", "dashboard", "definition-actions", "definition-path-params", "definition-path-params-seeded", "definition-proxied-bulk", "definition-proxied-listing", "definition-triggers", "density-app", "editable-view", "editable-view-edit", "foldout-detail", "trail-deep-path", "wizard", "wizard-accordion", "wizard-accumulative", "wizard-completion-error", "wizard-labels", "wizard-step-2", "yaml-component-ref", "yaml-display-components", "yaml-environment", "yaml-eyes-only", "yaml-field-types", "yaml-form-field-attributes", "yaml-layout-attributes", "yaml-menus-buttons", "yaml-partial", "yaml-slot-layouts", "yaml-template"];

/// The server of the cases that have one of their own: no pages in code, and the definitions of `specs/ui`.
pub fn server_of(_case: &str) -> Option<mateu::Mateu> {
    None
}

cases! {}
