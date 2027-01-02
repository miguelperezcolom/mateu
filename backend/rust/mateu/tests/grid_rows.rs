//! A click on a row of a fluent Grid (a column with an `action_id`): the action is offered and the method receives
//! the whole row as its `Parameters`.
use mateu::prelude::*;
use serde_json::{Value, json};

#[ui("/grid-rows")]
#[derive(Default)]
struct GridRows;

impl Page for GridRows {
    fn component(&self) -> Option<Component> {
        let grid = Grid::new(parts![GridColumn::new("Name").id("name").action_id("open")])
            .id("files")
            .tree(true)
            .expanded(true)
            .page(json!({"content": [{"name": "a.rs"}], "totalElements": 1}));
        Some(grid.into())
    }
}

#[actions]
impl GridRows {
    #[action]
    fn open(&self, Parameters(row): Parameters) -> Message {
        Message::new(format!("opened {}", row["name"].as_str().unwrap_or_default()))
    }
}

async fn ask(app: &Mateu, action: &str, parameters: Value) -> String {
    let body = json!({"route": "/grid-rows", "serverSideType": "GridRows", "actionId": action, "parameters": parameters});
    app.answer(&body, &RequestContext::default()).await.unwrap().to_string()
}

#[tokio::test]
async fn a_row_click_runs_the_columns_action_with_the_row() {
    let app = Mateu::new().page::<GridRows>().log(|_| {}).build().unwrap();
    let drawn = ask(&app, "", json!({})).await;
    assert!(drawn.contains("\"actionId\":\"open\"") && drawn.contains("\"expanded\":true"), "{drawn}");
    assert!(ask(&app, "open", json!({"name": "a.rs"})).await.contains("opened a.rs"));
}
