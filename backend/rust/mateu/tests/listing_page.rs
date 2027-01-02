//! What a listing with capabilities declares besides its rows works as on any other page: its own actions and
//! toolbar, and the page of the record it opens (Java's `ListingCapabilitiesPageSyncTest`).

use mateu::listing::{Found, List, Navigable, NoFilters, Query};
use mateu::prelude::*;
use mateu::{Mateu, RequestContext};
use serde_json::{Value, json};
use std::collections::HashSet;
use std::sync::Mutex;

static DONE: Mutex<Option<HashSet<String>>> = Mutex::new(None);

fn done(what: &str) {
    DONE.lock().unwrap().get_or_insert_default().insert(what.into());
}

#[model]
#[derive(Default, Clone)]
struct Mail {
    id: String,
    subject: String,
}

#[model]
#[derive(Default, Clone)]
struct Conversation {
    id: String,
    secret: String,
}

impl Page for Conversation {
    fn component(&self) -> Option<Component> {
        Some(VerticalLayout::new(parts![Text::new(format!("Dear {}", self.id)), Button::new("Reply", "reply")]).into())
    }
    fn toolbar(&self) -> Option<Vec<Component>> {
        Some(vec![Button::new("Forward", "forward").into()])
    }
}

#[actions]
impl Conversation {
    #[action]
    fn forward(&mut self) -> Message {
        Message::new(format!("forwarded {}", self.id))
    }
    #[action]
    fn reply(&mut self) -> Message {
        Message::new(format!("replied {}", self.id))
    }
}

#[ui("/inbox", title = "Inbox", split_crud)]
#[derive(Default)]
struct Inbox {}

impl List for Inbox {
    type Row = Mail;
    type Filters = NoFilters;
    async fn search(&self, _query: Query<NoFilters>) -> Result<Found<Mail>, ActionError> {
        Ok(Found::page(vec![Mail { id: "m1".into(), subject: "Hello".into() }], 1))
    }
}

impl Navigable for Inbox {
    type Detail = Conversation;
    async fn view(&self, id: &str) -> Result<Option<Conversation>, ActionError> {
        Ok(Some(Conversation { id: id.into(), secret: "raw field".into() }))
    }
}

#[actions]
impl Inbox {
    #[kpi("Unread")]
    fn unread(&self) -> i64 {
        3
    }
    #[list_toolbar_button]
    #[shortcut("e")]
    fn archive(&mut self) -> Message {
        Message::new("1 archived")
    }
    #[action]
    fn undo_last(&mut self) {
        done("undone");
    }
    #[action]
    fn again(&mut self) -> UiCommand {
        UiCommand::run_action("search", Value::Null)
    }
    #[toolbar]
    #[shortcut("c")]
    fn compose(&mut self) -> Message {
        Message::new("composing")
    }
    #[button]
    fn lonely(&mut self) -> Message {
        Message::new("never drawn")
    }
    #[allow(dead_code)]
    fn helper(&mut self) {
        done("helped");
    }
}

#[ui("/supplying", title = "Supplying")]
#[derive(Default)]
struct Supplying {}

impl Page for Supplying {
    fn toolbar(&self) -> Option<Vec<Component>> {
        Some(vec![Button::new("Sync", "sync").into()])
    }
}

impl List for Supplying {
    type Row = Mail;
    type Filters = NoFilters;
    async fn search(&self, _query: Query<NoFilters>) -> Result<Found<Mail>, ActionError> {
        Ok(Found::page(vec![], 0))
    }
}

impl Navigable for Supplying {
    type Detail = Mail;
    async fn view(&self, id: &str) -> Result<Option<Mail>, ActionError> {
        Ok(Some(Mail { id: id.into(), subject: String::new() }))
    }
}

#[actions]
impl Supplying {
    #[action]
    fn sync(&mut self) -> Message {
        Message::new("synced")
    }
}

static STATES: Mutex<Option<HashSet<String>>> = Mutex::new(None);

#[model]
#[derive(Default, Clone)]
struct Task {
    id: String,
    name: String,
    tick: ColumnAction,
}

#[model]
#[derive(Default, Clone)]
struct Order {
    id: String,
    #[field(header_badge(label = "State"))]
    state: String,
    #[field(read_only, on_row_selected(method = "chosen"))]
    tasks: Vec<Task>,
}

impl Page for Order {
    fn toolbar(&self) -> Option<Vec<Component>> {
        Some(vec![Button::new("Finish it", "finish").into()])
    }
}

fn finished(id: &str) {
    STATES.lock().unwrap().get_or_insert_default().insert(id.into());
}

#[actions]
impl Order {
    #[action]
    fn finish(&mut self) -> Vec<Effect> {
        finished(&self.id);
        self.state = "DONE".into();
        vec![Effect::Refresh, Message::new("now done").into()]
    }
    #[action]
    fn tick(&mut self, row: Clicked<Task>) -> Message {
        finished(&self.id);
        Message::new(format!("ticked {}", row.0.name))
    }
    #[action]
    fn tick_and_show(&mut self, row: Clicked<Task>) -> Vec<Effect> {
        finished(&self.id);
        self.state = "DONE".into();
        vec![Effect::Refresh, Message::new(format!("ticked {}", row.0.name)).into()]
    }
    #[action]
    fn chosen(&mut self) -> Message {
        Message::new("chosen")
    }
}

#[ui("/orders", title = "Orders")]
#[derive(Default)]
struct Orders {}

impl List for Orders {
    type Row = Mail;
    type Filters = NoFilters;
    async fn search(&self, _query: Query<NoFilters>) -> Result<Found<Mail>, ActionError> {
        Ok(Found::page(vec![Mail { id: "o1".into(), subject: "First".into() }], 1))
    }
}

impl Navigable for Orders {
    type Detail = Order;
    async fn view(&self, id: &str) -> Result<Option<Order>, ActionError> {
        let finished = STATES.lock().unwrap().get_or_insert_default().contains(id);
        let state = if finished { "DONE" } else { "NEW" };
        let tasks = vec![Task { id: "t1".into(), name: "Oil".into(), tick: ColumnAction::new("tick", "Tick") }];
        Ok(Some(Order { id: id.into(), state: state.into(), tasks }))
    }
}

async fn ask(route: &str, action: &str, parameters: Value) -> Value {
    let app = Mateu::new().page::<Inbox>().page::<Orders>().page::<Supplying>().build().unwrap();
    let base = format!("/{}", route.split('/').nth(1).unwrap());
    let rq = json!({"route": route, "consumedRoute": base, "actionId": action, "componentState": {}, "parameters": parameters, "initiatorComponentId": "x"});
    app.answer(&rq, &RequestContext::default()).await.unwrap_or_else(|refused| json!(format!("refused {refused}")))
}

async fn text(route: &str, action: &str, parameters: Value) -> String {
    ask(route, action, parameters).await.to_string()
}

fn has(answer: &str, said: &[&str]) {
    for one in said {
        assert!(answer.contains(one), "no {one} in {answer}");
    }
}

fn row() -> Value {
    json!({"_clickedRow": {"id": "t1", "name": "Oil"}})
}

#[tokio::test]
async fn a_record_made_of_components_shows_them_with_the_buttons_it_supplies() {
    let page = text("/inbox/m1", "", json!({})).await;
    has(&page, &["Dear m1", "\"actionId\":\"action-on-view-forward\"", "\"id\":\"reply\""]);
    assert!(!page.contains("\"fieldId\":\"secret\""), "{page}");
}

#[tokio::test]
async fn its_buttons_run() {
    has(&text("/inbox/m1", "reply", json!({})).await, &["replied m1"]);
    has(&text("/inbox/m1", "action-on-view-forward", json!({})).await, &["forwarded m1"]);
}

#[tokio::test]
async fn toolbar_methods_are_buttons_and_both_kinds_of_actions_are_claimed_by_the_list() {
    let answer = ask("/inbox", "", json!({})).await;
    let page = answer.to_string();
    has(&page, &["\"actionId\":\"action-on-row-compose\"", "\"shortcut\":\"c\"", "\"shortcut\":\"e\"", "\"kpis\":[{"]);
    let actions = answer["fragments"][0]["component"]["actions"].as_array().unwrap();
    for id in ["undoLast", "again", "action-on-row-compose", "action-on-row-archive"] {
        let action = actions.iter().find(|a| a["id"] == id).unwrap_or_else(|| panic!("no {id}"));
        assert_ne!(action["bubble"], true);
    }
    has(&text("/inbox", "action-on-row-compose", json!({})).await, &["composing"]);
    has(&text("/inbox", "view", json!({"id": "m1"})).await, &["\"type\":\"Drawer\""]);
}

#[tokio::test]
async fn an_action_of_the_listing_runs_and_an_unmarked_method_does_not() {
    has(&text("/inbox", "undoLast", json!({})).await, &["mateu-crud:listing-changed"]);
    has(&text("/inbox", "helper", json!({})).await, &["refused"]);
    let done = DONE.lock().unwrap().clone().unwrap_or_default();
    assert!(done.contains("undone") && !done.contains("helped"), "{done:?}");
}

#[tokio::test]
async fn running_the_search_from_an_action_refreshes_the_list() {
    has(&text("/inbox", "again", json!({})).await, &["mateu-crud:listing-changed"]);
}

#[tokio::test]
async fn a_supplied_button_naming_a_method_of_the_listing_runs_it() {
    has(&text("/supplying", "", json!({})).await, &["\"actionId\":\"action-on-row-sync\""]);
    has(&text("/supplying", "action-on-row-sync", json!({})).await, &["synced"]);
}

#[tokio::test]
async fn the_record_a_toolbar_button_answers_is_shown_with_its_new_values() {
    has(&text("/orders/a1", "action-on-view-finish", json!({})).await, &["now done", "DONE", "Back to list"]);
}

#[tokio::test]
async fn a_rows_button_that_only_says_something_shows_the_record_again() {
    has(&text("/orders/a2", "", json!({})).await, &["action-on-row-*"]);
    has(&text("/orders/a2", "action-on-row-tick", row()).await, &["ticked Oil", "Back to list", "DONE"]);
}

#[tokio::test]
async fn the_record_a_rows_button_answers_is_shown_on_its_page() {
    has(&text("/orders/a3", "action-on-row-tickAndShow", row()).await, &["ticked Oil", "Back to list", "action-on-view-finish", "DONE"]);
}

#[tokio::test]
async fn a_row_selected_runs_the_records_method() {
    has(&text("/orders/a4", "", json!({})).await, &["\"id\":\"chosen\""]);
    has(&text("/orders/a4", "chosen", json!({})).await, &["chosen"]);
}
