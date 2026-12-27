//! Pages, routes, menus and data sources written in YAML, and the pages composed from what their fields are.

use crate::core::request::{Answer, Exchange};
use crate::{Component, Model};

/// Asked after the lists and before the pages in code.
pub async fn before(_exchange: Exchange<'_>) -> Answer {
    Ok(None)
}

/// The content of a page whose fields are components and ask for a template (a dashboard, a welcome page).
pub fn composed(_page: &dyn Model) -> Option<Component> {
    None
}
