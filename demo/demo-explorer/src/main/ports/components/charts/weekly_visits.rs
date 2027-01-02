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
        Some(wire::ChartDto::new().chart_type(wire::ChartTypeDto::Bar).chart_data(data).into())
    }
}
