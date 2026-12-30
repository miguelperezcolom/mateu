// Mark closed Mondays and open an event or a date to see its details.
use mateu::prelude::*;

use chrono::{Datelike, Days, Local, Weekday};

#[ui("/calendar-page")]
#[derive(Default)]
pub struct ExhibitionCalendar;

impl Page for ExhibitionCalendar {
    fn component(&self) -> Option<Component> {
        let today = Local::now().date_naive();
        let date = |n| (today + Days::new(n)).to_string();
        let event = |id: &str, title: &str, n, color: &str| wire::CalendarEventDto::new()
            .id(id).action_id(id).title(title).date(date(n)).color(color);
        let events = vec![
            event("tour", "Curator's tour", 0, "#6b8e23").start_time("11:00").end_time("12:00"),
            event("opening", "Opening night · Impressions of light", 2, "#7b3f8c").start_time("19:00").end_time("22:00"),
            event("install", "Installation · gallery 6", 5, "#2c6e8f").end_date(date(8)),
            event("courier", "Loan courier arrives", 12, "#c74634").start_time("09:30").end_time("10:30"),
        ];
        let days = (0..84).map(|i| today - Days::new(42) + Days::new(i))
            .filter(|d| d.weekday() == Weekday::Mon)
            .map(|d| wire::CalendarDayDto::new().date(d.to_string()).label("Closed").tone("warning"))
            .collect::<Vec<_>>();
        let calendar = Calendar::new(date(0)).events(events).days(days).day_action_id("day")
            .views(["month", "week", "day", "list"].map(String::from));
        Some(VerticalLayout::new(parts![Button::new("Create", "create"), calendar]).into())
    }
}

#[actions]
impl ExhibitionCalendar {
    #[action] fn tour(&self) -> Message { Message::info("Curator's tour") }
    #[action] fn opening(&self) -> Message { Message::info("Opening night · Impressions of light") }
    #[action] fn install(&self) -> Message { Message::info("Installation · gallery 6") }
    #[action] fn courier(&self) -> Message { Message::info("Loan courier arrives") }
    #[action] fn day(&self, p: Parameters) -> Message {
        let date = p.0.get("_date").and_then(|v| v.as_str()).unwrap_or_default();
        Message::info(format!("Group bookings on {date}"))
    }
    #[action]
    fn create(&self) -> Message { Message::success("A new-event form would open here.") }
}
