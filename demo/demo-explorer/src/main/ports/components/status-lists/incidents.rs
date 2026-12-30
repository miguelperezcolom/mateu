// The status colour distinguishes open incidents from work in progress.
use mateu::prelude::*;

#[ui("/incidents")]
#[derive(Default)]
pub struct Incidents {}

impl Page for Incidents {
    fn component(&self) -> Option<Component> {
        Some(StatusList::new(vec![
            wire::StatusItemDto::new().id("305").title("Room 305 — air conditioning")
                .description("Reported 08:40").status("Open").status_color("error"),
            wire::StatusItemDto::new().id("118").title("Room 118 — leaking tap")
                .description("Plumber on the way").status("In progress").status_color("warning"),
        ]).into())
    }
}
