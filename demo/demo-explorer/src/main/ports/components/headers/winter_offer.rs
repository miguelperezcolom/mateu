// The overline dates the offer and the subtitle explains when it applies.
use mateu::prelude::*;

#[ui("/winter-offer")]
#[derive(Default)]
pub struct WinterOffer {}

impl Page for WinterOffer {
    fn component(&self) -> Option<Component> {
        Some(HeroSection::new("Stay three nights, pay two")
            .overline("Winter 2026")
            .subtitle("Every weekend from December to February")
            .centered(true)
            .into())
    }
}
