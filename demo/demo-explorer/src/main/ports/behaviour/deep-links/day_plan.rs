// Use a date in the URL so the next day can be bookmarked.
use mateu::prelude::*;
use chrono::{Datelike, Duration, NaiveDate};

#[ui("/x/behaviour/deep-links/days/:date")]
pub struct DayPlan {
    #[field(read_only)] date: String,
}

impl Default for DayPlan {
    fn default() -> Self { Self { date: "2026-12-20".into() } }
}

impl Page for DayPlan {
    fn title(&self) -> Option<String> { Some(format!("Plan for {}", self.date)) }

    fn header(&self) -> Option<Vec<Component>> {
        let day = self.date.parse::<NaiveDate>().ok()?;
        Some(parts![Text::new(format!("{} arrivals", day.day() % 5 + 2))])
    }
}

impl DayPlan {
    fn move_by(&self, days: i64) -> Option<UiCommand> {
        let day = self.date.parse::<NaiveDate>().ok()?.checked_add_signed(Duration::days(days))?;
        Some(UiCommand::navigate_to(format!("/x/behaviour/deep-links/days/{day}")))
    }
}

#[actions]
impl DayPlan {
    #[button("‹ Previous day")] fn previous(&self) -> Option<UiCommand> { self.move_by(-1) }
    #[button("Next day ›")] fn next(&self) -> Option<UiCommand> { self.move_by(1) }
}
