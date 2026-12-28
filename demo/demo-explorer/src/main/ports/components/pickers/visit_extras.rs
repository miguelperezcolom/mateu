// The picker updates the total as extras are selected.
use mateu::prelude::*;

#[ui("/visit-extras")]
#[derive(Default)]
pub struct VisitExtras {}

impl Page for VisitExtras {
    fn component(&self) -> Option<Component> {
        Some(wire::AddOnPickerDto::new().currency("€").total_label("Extras").items(vec![
            wire::AddOnDto::new().id("audio").title("Audio guide").price(5.0),
            wire::AddOnDto::new().id("book").title("Catalogue").price(18.0),
        ]).into())
    }
}
