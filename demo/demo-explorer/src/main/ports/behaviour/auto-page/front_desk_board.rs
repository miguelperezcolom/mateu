// Two metrics and a panel make a dashboard.
use mateu::prelude::*;

#[ui("/front-desk-board", title = "Front desk board")]
pub struct FrontDeskBoard {
    arrivals: Component,
    departures: Component,
    #[field(panel("Notes"))] notes: Component,
}

impl Default for FrontDeskBoard {
    fn default() -> Self {
        Self {
            arrivals: MetricCard::new("Arrivals", "12").trend("up")
                .timeframe("today").action_id("openArrivals").into(),
            departures: MetricCard::new("Departures", "9").timeframe("today").into(),
            notes: Text::new("Two VIPs arriving at noon.").into(),
        }
    }
}

#[actions]
impl FrontDeskBoard {
    #[action]
    fn open_arrivals(&self) -> Message { Message::new("Drilling into today's 12 arrivals") }
}
