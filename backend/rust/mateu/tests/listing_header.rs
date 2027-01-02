//! A navigable listing keeps the groups of a hand-written search, as a plain one does.

use mateu::prelude::*;
use mateu::{Mateu, RequestContext};
use serde_json::json;

#[model]
#[derive(Default, Clone)]
struct Guest {
    id: String,
    #[field(group_by)]
    movement: String,
}

#[ui("/today", title = "Today")]
#[derive(Default)]
struct Today;

impl List for Today {
    type Row = Guest;
    type Filters = NoFilters;
    async fn search(&self, _: Query<NoFilters>) -> Result<Found<Guest>, ActionError> {
        let one = |id: &str, movement: &str| Guest { id: id.into(), movement: movement.into() };
        Ok(vec![one("1", "Arrivals"), one("2", "Arrivals"), one("3", "Departures")].into())
    }
}
impl Navigable for Today {
    type Detail = Guest;
    async fn view(&self, _: &str) -> Result<Option<Guest>, ActionError> {
        Ok(None)
    }
}

#[tokio::test]
async fn a_navigable_listing_counts_its_groups() {
    let mateu = Mateu::new().page::<Today>().build().unwrap();
    let body = json!({"route": "/today", "actionId": "search", "serverSideType": "Today", "componentState": {}});

    let answer = mateu.answer(&body, &RequestContext::default()).await.unwrap();

    let groups = &answer["fragments"][0]["data"]["crud"]["groups"];
    assert_eq!((&groups[0]["value"], &groups[0]["count"]), (&json!("Arrivals"), &json!(2)));
    assert_eq!((&groups[1]["value"], &groups[1]["count"]), (&json!("Departures"), &json!(1)));
}
