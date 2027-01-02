// Each value in the series belongs to the label at the same position.
use mateu::prelude::*;

#[ui("/weekly-visits")]
#[derive(Default)]
pub struct WeeklyVisits {}

impl Page for WeeklyVisits {
    fn component(&self) -> Option<Component> {
        let visits = wire::ChartDatasetDto::new().label("Visitors").data(vec![120.0, 165.0, 140.0]);
        let data = wire::ChartDataDto::new()
            .labels(["Mon", "Tue", "Wed"].map(String::from))
            .datasets(vec![visits]);
        Some(wire::ChartDto::new().chart_type(wire::ChartTypeDto::Bar).chart_data(data).action_id("visits").into())
    }
}

#[actions]
impl WeeklyVisits {
    // A bar was pressed: the chart says which one.
    #[action]
    fn visits(&self, parameters: Parameters) -> Message {
        let bar = |name: &str| parameters.0.get(name).map(|v| v.as_str().map(String::from).unwrap_or_else(|| v.to_string())).unwrap_or_default();
        Message::success(format!("{}: {} visitors", bar("_label"), bar("_value")))
    }
}
