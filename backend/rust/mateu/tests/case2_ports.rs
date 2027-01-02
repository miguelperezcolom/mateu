//! What case 2 found missing outside Java: the record page's buttons, the buttons of the rows of a form's list, the
//! record beside a `@split_crud` list, and the not-found page.

use mateu::listing::{Found, List, Navigable, NoFilters, Query};
use mateu::prelude::*;
use mateu::{Mateu, RequestContext};
use serde_json::{Value, json};

#[model]
#[derive(Default, Clone)]
struct Rate {
    id: String,
    name: String,
    saves: i64,
}

#[actions]
impl Rate {
    #[toolbar]
    fn publish(&mut self) -> Message {
        Message::new(format!("published {}", self.id))
    }
    #[button]
    fn save(&mut self) -> Message {
        Message::new(format!("saved {}", self.id))
    }
    #[action]
    fn undrawn(&mut self) -> Message {
        Message::new("undrawn")
    }
}

async fn rate(id: &str) -> Option<Rate> {
    (id == "7").then(|| Rate { id: id.into(), name: "BAR".into(), saves: 0 })
}

macro_rules! rates {
    ($list:ident) => {
        impl List for $list {
            type Row = Rate;
            type Filters = NoFilters;
            async fn search(&self, _query: Query<NoFilters>) -> Result<Found<Rate>, ActionError> {
                Ok(Found::page(rate("7").await.into_iter().collect(), 1))
            }
        }
        impl Navigable for $list {
            type Detail = Rate;
            async fn view(&self, id: &str) -> Result<Option<Rate>, ActionError> {
                Ok(rate(id).await)
            }
        }
    };
}

#[ui("/rates", title = "Rates")]
#[derive(Default)]
struct Rates;
rates!(Rates);

#[ui("/split", title = "Split", split_crud)]
#[derive(Default)]
struct Split;
rates!(Split);

#[model]
#[derive(Default, Clone)]
struct Line {
    id: String,
    concept: String,
    r#move: ColumnAction,
}

#[ui("/account", title = "Account")]
struct Account {
    lines: Vec<Line>,
}

impl Default for Account {
    fn default() -> Self {
        let line = |id: &str, concept: &str| Line { id: id.into(), concept: concept.into(), r#move: ColumnAction::new("move_line", "Move") };
        Self { lines: vec![line("1", "Room"), line("2", "Minibar")] }
    }
}

#[actions]
impl Account {
    #[action]
    fn move_line(&mut self, row: Clicked<Line>) -> Message {
        Message::new(format!("move {}", row.0.concept))
    }
}

fn app() -> Mateu {
    Mateu::new().page::<Rates>().page::<Split>().page::<Account>().build().unwrap()
}

/// A refused call answers what was refused, as text.
async fn ask(route: &str, action: &str, server_side_type: &str, state: Value, parameters: Value) -> Value {
    let rq = json!({"route": route, "actionId": action, "serverSideType": server_side_type, "componentState": state, "parameters": parameters});
    app().answer(&rq, &RequestContext::default()).await.unwrap_or_else(|refused| json!(refused.to_string()))
}

/// Every object of the answer that says `key: value`.
fn all<'v>(value: &'v Value, key: &str, said: &str, out: &mut Vec<&'v Value>) {
    match value {
        Value::Object(map) => {
            if map.get(key).and_then(Value::as_str) == Some(said) {
                out.push(value);
            }
            map.values().for_each(|v| all(v, key, said, out));
        }
        Value::Array(items) => items.iter().for_each(|v| all(v, key, said, out)),
        _ => {}
    }
}

fn says(value: &Value, key: &str, said: &str) -> bool {
    let mut out = vec![];
    all(value, key, said, &mut out);
    !out.is_empty()
}

fn server_type(value: &Value) -> String {
    fn find(v: &Value) -> Option<&str> {
        match v {
            Value::Object(m) => m.get("serverSideType").and_then(Value::as_str).or_else(|| m.values().find_map(find)),
            Value::Array(a) => a.iter().find_map(find),
            _ => None,
        }
    }
    find(value).unwrap_or_default().into()
}

#[tokio::test]
async fn the_record_page_draws_and_runs_the_details_buttons() {
    let page = ask("/rates/7", "", "", json!({}), json!({})).await;
    assert!(says(&page, "actionId", "action-on-view-publish"), "{page}");
    assert!(says(&page, "actionId", "action-on-view-save"), "{page}");
    let kind = server_type(&page);
    let published = ask("/rates/7", "action-on-view-publish", &kind, json!({}), json!({})).await;
    assert!(says(&published, "text", "published 7"), "{published}");
    let saved = ask("/rates/7", "action-on-view-save", &kind, json!({}), json!({})).await;
    assert!(says(&saved, "text", "saved 7"), "{saved}");
}

#[tokio::test]
async fn the_record_page_runs_only_the_declared_buttons() {
    let kind = server_type(&ask("/rates/7", "", "", json!({}), json!({})).await);
    for action in ["undrawn", "action-on-view-undrawn", "publish", "view"] {
        let answer = ask("/rates/7", action, &kind, json!({}), json!({})).await;
        for text in ["undrawn", "published 7", "saved 7"] {
            assert!(!says(&answer, "text", text), "{action}: {answer}");
        }
    }
}

#[tokio::test]
async fn a_missing_record_answers_the_not_found_page() {
    let page = ask("/rates/99", "", "", json!({}), json!({})).await;
    assert!(says(&page, "type", "NotFound"), "{page}");
}

#[tokio::test]
async fn with_split_crud_the_record_opens_beside_the_list() {
    let kind = server_type(&ask("/split", "", "", json!({}), json!({})).await);
    let opened = ask("/split", "view", &kind, json!({}), json!({"id": "7"})).await;
    assert!(says(&opened, "type", "Drawer"), "{opened}");
    assert!(says(&opened, "actionId", "action-on-view-publish"), "{opened}");
}

#[tokio::test]
async fn the_rows_of_a_forms_list_carry_buttons_that_run_the_forms_method() {
    let page = ask("/account", "", "", json!({}), json!({})).await;
    assert!(says(&page, "dataType", "action"), "{page}");
    assert!(says(&page, "id", "action-on-row-*"), "{page}");
    assert!(says(&page, "methodNameInCrud", "moveLine"), "{page}");
    let kind = server_type(&page);
    let lines = json!([{"id": "1", "concept": "Room", "_rowNumber": 0}, {"id": "2", "concept": "Minibar", "_rowNumber": 1}]);
    let row = json!({"id": "2", "concept": "Minibar", "_rowNumber": 1});
    let moved = ask("/account", "action-on-row-moveLine", &kind, json!({"lines": lines}), json!({"_clickedRow": row})).await;
    assert!(says(&moved, "text", "move Minibar"), "{moved}");
    let forged = ask("/account", "action-on-row-opened", &kind, json!({}), json!({"_clickedRow": row})).await;
    assert!(!says(&forged, "text", "move Minibar"), "{forged}");
}
