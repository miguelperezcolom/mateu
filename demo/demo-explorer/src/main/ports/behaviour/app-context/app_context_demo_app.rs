// Select a fiscal year and one of forty hotels in the application header.
use mateu::prelude::*;
#[derive(Choices, Clone, Debug)]
enum FiscalYear { FY2025, FY2026, FY2027 }

#[ui("/bookings", title = "Bookings today")]
pub struct BookingsToday {
    #[field(plain_text)] hotel: String,
    #[field(plain_text)] year: String,
}

impl Default for BookingsToday {
    fn default() -> Self {
        Self { hotel: "${appState.hotel}".into(), year: "${appState.fiscalYear}".into() }
    }
}

#[ui("/app-context", app = "App context demo")]
#[derive(Default)]
pub struct AppContextDemoApp {}

#[actions]
impl AppContextDemoApp {
    #[app_context("Year", default_value = "FY2026")]
    fn fiscal_year(&self) -> FiscalYear { FiscalYear::FY2025 }
    #[app_context("Hotel")]
    fn hotel(&self) -> String { String::new() }
    #[menu_item("Bookings", view = BookingsToday)]
    fn bookings(&self) {}
}

impl AppPage for AppContextDemoApp {
    fn context_options(&self, _: &str) -> Vec<wire::OptionDto> {
        let cities = ["Palma", "Madrid", "Lisbon", "Paris", "Rome", "Berlin"];
        (1..=40).map(|i| wire::OptionDto::new().value(format!("H{i}"))
            .label(format!("Hotel {} {i}", cities[i % 6]))).collect()
    }
}
