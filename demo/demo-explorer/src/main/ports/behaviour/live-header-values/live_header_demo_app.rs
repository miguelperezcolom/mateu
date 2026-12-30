// Display the business date and arrivals in the front desk header.
use mateu::prelude::*;
use chrono::{Days, NaiveDate};
use std::sync::atomic::{AtomicU64, Ordering};

static DAYS: AtomicU64 = AtomicU64::new(0);
static ARRIVALS: AtomicU64 = AtomicU64::new(12);

fn date(n: u64) -> String {
    (NaiveDate::from_ymd_opt(2026, 11, 8).unwrap() + Days::new(n)).to_string()
}

#[ui("/live-header-values", app("Live header values demo"))]
#[derive(Default)]
pub struct LiveHeaderDemoApp;

impl AppPage for LiveHeaderDemoApp {
    fn shell(&self) -> Option<AppShell> {
        Some(AppShell {
            menu: vec![MenuEntry::new("Front desk", "/front-desk")],
            wire: wire::AppDto::new().title("Live header values demo").header_values(vec![
                wire::HeaderValueDto::new().id("businessDate").label("Business date").value(date(DAYS.load(Ordering::Relaxed))),
                wire::HeaderValueDto::new().id("arrivals").label("Arrivals").value(ARRIVALS.load(Ordering::Relaxed).to_string()),
            ]),
            ..AppShell::default()
        })
    }
}

#[ui("/front-desk")]
#[derive(Default)]
pub struct FrontDesk;

#[actions]
impl FrontDesk {
    #[button("Close the day")]
    fn close_the_day(&self) -> Message {
        let next = date(DAYS.fetch_add(1, Ordering::Relaxed) + 1);
        Message::success(format!("Day closed — the business date is now {next}"))
    }
    #[button("One more arrival")]
    fn one_more_arrival(&self) -> Message {
        ARRIVALS.fetch_add(1, Ordering::Relaxed);
        Message::new("Arrival registered")
    }
}
