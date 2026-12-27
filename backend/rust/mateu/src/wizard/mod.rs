//! Pages in steps, and the other whole-page archetypes.

use crate::core::request::{Answer, Exchange};
use crate::meta::TypeMeta;

/// What the core asks of a wizard, whatever the types of its steps.
///
/// The trait a user implements is another one, typed; this one is implemented for every type that has it.
pub trait AnyWizard: Send + Sync {}

/// Asked once the page's type is known, before it is made as an ordinary page.
pub async fn for_type(_exchange: Exchange<'_>, _page: &'static TypeMeta) -> Answer {
    Ok(None)
}
