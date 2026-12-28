// Each field contributes one figure to the page header.
use mateu::prelude::*;

#[ui("/front-desk-kpis", title = "Front desk")]
pub struct FrontDeskKpis {
    #[field(kpi = "Arrivals")]
    arrivals: String,
    #[field(kpi = "In house")]
    in_house: String,
    #[field(kpi = "Room revenue")]
    room_revenue: String,
}

impl Default for FrontDeskKpis {
    fn default() -> Self {
        Self {
            arrivals: "42".into(),
            in_house: "196 guests".into(),
            room_revenue: "€ 184,320".into(),
        }
    }
}
