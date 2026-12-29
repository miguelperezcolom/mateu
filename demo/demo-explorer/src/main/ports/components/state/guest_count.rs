// The action changes one number and refreshes the page.
use mateu::prelude::*;

#[ui("/guest-count", title = "Visitors")]
#[derive(Default)]
pub struct GuestCount {
    count: i64,
}

#[actions]
impl GuestCount {
    #[toolbar]
    fn arrive(&mut self) -> Effect {
        self.count += 1;
        Effect::Refresh
    }
}
