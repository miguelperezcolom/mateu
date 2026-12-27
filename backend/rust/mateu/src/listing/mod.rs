//! Lists of records: CRUDs, listings, matrices, subresources and routed tabs.

use crate::core::request::{Answer, Exchange};

/// What the core asks of a page that lists records, whatever the type of its rows.
///
/// The trait a user implements is another one, typed; this one is implemented for every type that has it.
pub trait AnyListing: Send + Sync {}

/// Asked before any page is made: a route or an action of a list is answered here.
pub async fn before(_exchange: Exchange<'_>) -> Answer {
    Ok(None)
}
