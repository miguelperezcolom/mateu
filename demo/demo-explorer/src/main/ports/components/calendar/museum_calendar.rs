// The anchor date selects the month containing both events.
use mateu::prelude::*;

#[ui("/museum-calendar")]
#[derive(Default)]
pub struct MuseumCalendar {}

impl Page for MuseumCalendar {
    fn component(&self) -> Option<Component> {
        let events = vec![
            wire::CalendarEventDto::new().id("tour").title("Guided tour").date("2026-11-10"),
            wire::CalendarEventDto::new().id("gala").title("Patrons' gala").date("2026-11-21"),
        ];
        Some(Calendar::new("2026-11-01").events(events).into())
    }
}
