//! Pages, routes, menus and data sources written in YAML, and the pages composed from what their fields are.

mod archetypes;

pub(crate) use archetypes::composed;

use crate::core::request::{Answer, Exchange};

/// Asked after the lists and before the pages in code.
pub(crate) async fn before(_exchange: Exchange<'_>) -> Answer {
    Ok(None)
}
