// The painting stays visible while the visitor switches tabs.
use mateu::prelude::*;

#[ui("/item-overview")]
#[derive(Default)]
pub struct ArtworkOverview {}

impl Page for ArtworkOverview {
    fn component(&self) -> Option<Component> {
        let md = |s: &str| wire::MarkdownDto::new().markdown(s);
        let info = md("### Water Lilies
- **Artist:** Claude Monet
- **Date:** 1906
- **Medium:** Oil on canvas
- **Size:** 89.9 × 94.1 cm
- **Location:** On loan to SMK");
        let data = wire::ChartDataDto::new()
            .labels(["Jun", "Jul", "Aug", "Sep", "Oct"].map(String::from))
            .datasets(vec![wire::ChartDatasetDto::new().label("Visitors (k)")
                .data(vec![31.0, 42.0, 47.0, 29.0, 24.0])]);
        let chart = wire::ChartDto::new().chart_type(wire::ChartTypeDto::Line).chart_data(data);
        let description = md("One of some 250 paintings of the lily pond at Giverny. The horizon has gone: only water, reflected sky and the flowers remain.");
        let provenance = md("| Year | Owner |
|---|---|
| 1906 | The artist |
| 1926 | Durand-Ruel, Paris |
| 1955 | Acquired by the museum |");
        let tabs = TabLayout::new(parts![
            Tab::new("Description", parts![description]),
            Tab::new("Visitors", parts![chart]),
            Tab::new("Provenance", parts![provenance]),
        ]);
        Some(HorizontalLayout::new(parts![info, tabs]).spacing(true).into())
    }
}
