// This destination accepts rows of the artwork drag type.
use mateu::prelude::*;

#[ui("/loan-crate")]
#[derive(Default)]
pub struct LoanCrate {}

impl Page for LoanCrate {
    fn component(&self) -> Option<Component> {
        Some(wire::DropZoneDto::new().accept("artwork").title("Crate 1").subtitle("Paris").into())
    }
}
