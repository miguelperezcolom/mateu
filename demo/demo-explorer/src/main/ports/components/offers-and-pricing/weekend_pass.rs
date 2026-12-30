// An offer can display a price without a purchase action.
use mateu::prelude::*;

#[ui("/weekend-pass")]
#[derive(Default)]
pub struct WeekendPass {}

impl Page for WeekendPass {
    fn component(&self) -> Option<Component> {
        Some(wire::OfferCardDto::new()
            .title("Weekend pass").subtitle("Two museums").price_label("€ 24").into())
    }
}
