// Drill into the visitor metric above the bar chart.
use mateu::prelude::*;

#[ui("/dashboard", title = "Museum operations")]
pub struct MuseumDashboard {
    visitors: Component,
    loans: Component,
    #[field(panel("Visitors per museum", subtitle = "Last 30 days", col_span = 2))]
    per_museum: Component,
}

impl Default for MuseumDashboard {
    fn default() -> Self {
        let series = wire::ChartDatasetDto::new().label("Visitors").data(vec![26400.0, 9800.0, 12010.0]);
        let data = wire::ChartDataDto::new()
            .labels(["The Met", "SMK", "Cleveland"].map(String::from)).datasets(vec![series]);
        Self {
            visitors: MetricCard::new("Visitors", "48,210").trend("up").trend_label("+6% vs last month")
                .timeframe("This month").action_id("drillIntoVisitors").into(),
            loans: MetricCard::new("Active loans", "37").timeframe("Today").into(),
            per_museum: wire::ChartDto::new().chart_type(wire::ChartTypeDto::Bar).chart_data(data).into(),
        }
    }
}

#[actions]
impl MuseumDashboard {
    #[action]
    fn drill_into_visitors(&self) -> Message { Message::new("Drilling into visitors…") }
}
