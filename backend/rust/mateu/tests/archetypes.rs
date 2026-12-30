//! Wizards, editable views and collections, beyond what the corpus asks of them.

use mateu::prelude::*;
use serde_json::{Value, json};
use std::sync::Mutex;

fn server() -> Mateu {
    let mateu = Mateu::new().page::<Booking>().page::<InvoicePage>().page::<LockedPage>().page::<Rooms>().page::<Board>().page::<Onboarding>().page::<Shut>();
    mateu.log(|_| {}).build().unwrap()
}

async fn ask(body: Value) -> Value {
    let mateu = server();
    let action = body["actionId"].as_str().unwrap_or_default().to_string();
    mateu.answer(&body, &RequestContext::default()).await.unwrap_or_else(|refused| {
        let mut out = mateu.error(refused.into(), &action, "ref");
        out["refused"] = true.into();
        out
    })
}

fn find<'v>(value: &'v Value, test: &dyn Fn(&Value) -> bool) -> Option<&'v Value> {
    if test(value) {
        return Some(value);
    }
    match value {
        Value::Array(items) => items.iter().find_map(|v| find(v, test)),
        Value::Object(members) => members.values().find_map(|v| find(v, test)),
        _ => None,
    }
}
fn field<'v>(answer: &'v Value, id: &str) -> Option<&'v Value> {
    find(answer, &|v| v["type"] == "FormField" && v["fieldId"] == id)
}
fn button<'v>(answer: &'v Value, id: &str) -> Option<&'v Value> {
    find(answer, &|v| v["type"] == "Button" && v["actionId"] == id)
}

#[ui("/booking", title = "Booking", wizard(progress = "steps"))]
struct Booking {
    #[field(required, step = 1)]
    guest: String,
    #[field(step = 1)]
    airport_transfer: bool,
    #[field(step = 2)]
    flight: String,
    #[field(step = 3, min = 1)]
    nights: i64,
    #[field(step = 4)]
    locator: String,
}
impl Default for Booking {
    fn default() -> Self {
        Self { guest: String::new(), airport_transfer: false, flight: String::new(), nights: 1, locator: String::new() }
    }
}
impl Wizard for Booking {
    fn step_applies(&self, step: i64) -> bool {
        step != 2 || self.airport_transfer
    }
    fn before_step(&mut self, _: i64, _: i64) -> Option<Effect> {
        (self.guest == "nobody").then(|| Message::error("Who is it?").into())
    }
    fn on_next(&mut self, _: i64, _: i64) {
        self.guest = self.guest.trim().into();
    }
}
#[actions]
impl Booking {
    #[wizard_completion("Book")]
    fn book(&mut self) {
        self.locator = "ABC123".into();
    }
    #[button]
    fn cancel_all(&self) {}
}

fn step(state: Value, action: &str) -> Value {
    json!({"route": "/booking", "actionId": action, "componentState": state})
}

#[tokio::test]
async fn a_wizard_is_left_only_with_its_step_filled_in() {
    let answer = ask(step(json!({"guest": " "}), "next")).await;
    assert_eq!(answer["messages"][0]["text"], "Fill in the required fields: Guest");
    assert_eq!(answer["fragments"], json!([]));
}

#[tokio::test]
async fn a_step_that_does_not_apply_is_passed_over_both_ways() {
    let answer = ask(step(json!({"guest": " Ada "}), "next")).await;
    assert!(field(&answer, "nights").is_some() && field(&answer, "flight").is_none());
    assert_eq!(answer["fragments"][0]["state"]["guest"], "Ada");
    assert_eq!(answer["fragments"][0]["state"]["__step"], 3);
    let answer = ask(step(json!({"guest": "Ada", "airportTransfer": true}), "next")).await;
    assert!(field(&answer, "flight").is_some());
    let answer = ask(step(json!({"guest": "Ada", "__step": 3}), "back")).await;
    assert!(field(&answer, "guest").is_some());
}

#[tokio::test]
async fn a_wizard_ends_on_its_result() {
    let answer = ask(step(json!({"guest": "Ada", "__step": 3, "nights": 2}), "book")).await;
    assert_eq!(answer["fragments"][0]["state"]["locator"], "ABC123");
    assert_eq!(field(&answer, "locator").unwrap()["readOnly"], true);
    assert!(button(&answer, "back").is_none());
}

#[tokio::test]
async fn a_wizard_does_not_end_early_nor_with_an_earlier_step_left_blank() {
    let answer = ask(step(json!({"guest": "Ada", "__step": 1}), "book")).await;
    assert_eq!(answer["messages"][0]["text"], "The wizard cannot complete from this step");
    let answer = ask(step(json!({"__step": 3, "nights": 2}), "book")).await;
    assert_eq!(answer["messages"][0]["text"], "Fill in the required fields: Guest");
    let answer = ask(step(json!({"guest": "Ada", "__step": 3, "nights": 0}), "book")).await;
    assert!(answer["messages"][0]["text"].as_str().unwrap().contains("at least 1"), "{answer}");
}

#[tokio::test]
async fn a_wizard_can_hold_the_user_back() {
    let answer = ask(step(json!({"guest": "nobody"}), "next")).await;
    assert_eq!(answer["messages"][0]["text"], "Who is it?");
}

#[tokio::test]
async fn odd_steps_answer_a_page() {
    for state in [json!({"__step": -4}), json!({"__step": 1e300}), json!({"__step": "x"}), json!({"__step": 99})] {
        assert!(!ask(step(state, "")).await["fragments"][0].is_null());
    }
    for id in ["step-9", "step--1", "step-x", ""] {
        let mut body = step(json!({"guest": "Ada", "__step": 3}), "goToStep");
        body["parameters"] = json!({"_stepId": id});
        assert!(field(&ask(body).await, "nights").is_some());
    }
}

static SAVED: Mutex<Vec<(String, i64)>> = Mutex::new(vec![]);

#[model]
#[derive(Default)]
struct Invoice {
    #[field(required)]
    customer: String,
    #[field(read_only)]
    total: i64,
    #[field(hidden_in_editor)]
    audit: String,
}
#[ui("/invoices/:id")]
#[derive(Default)]
struct InvoicePage {
    id: String,
}
impl EditableView for InvoicePage {
    type Record = Invoice;
    async fn load(&self, _: &RequestContext) -> Result<Invoice, ActionError> {
        Ok(Invoice { customer: format!("Customer {}", self.id), total: 240, audit: "made by Ada".into() })
    }
    async fn save(&self, invoice: Invoice, _: &RequestContext) -> Result<(), ActionError> {
        assert_eq!(invoice.audit, "made by Ada");
        SAVED.lock().unwrap().push((format!("{} {}", self.id, invoice.customer), invoice.total));
        Ok(())
    }
}

#[tokio::test]
async fn a_record_is_saved_with_only_what_may_change() {
    let answer = ask(json!({"route": "/invoices/42"})).await;
    assert_eq!(answer["fragments"][0]["state"]["customer"], "Customer 42");
    let state = json!({"customer": "Ada", "total": 1, "audit": "nobody"});
    let answer = ask(json!({"route": "/invoices/42/edit", "actionId": "save", "componentState": state})).await;
    assert_eq!(*SAVED.lock().unwrap(), [("42 Ada".to_string(), 240)]);
    assert_eq!(answer["messages"][0]["text"], "Saved successfully");
    let commands: Vec<_> = answer["commands"].as_array().unwrap().iter().map(|c| c["type"].as_str().unwrap()).collect();
    assert_eq!(commands, ["SetWindowTitle", "MarkAsClean", "PushStateToHistory"]);
    let answer = ask(json!({"route": "/invoices/42/edit", "actionId": "save", "componentState": {"customer": ""}})).await;
    assert!(answer["messages"][0]["text"].as_str().unwrap().contains("Cannot be empty"));
    assert_eq!(SAVED.lock().unwrap().len(), 1);
}

#[ui("/locked")]
#[derive(Default)]
struct LockedPage;
impl EditableView for LockedPage {
    type Record = Invoice;
    async fn load(&self, _: &RequestContext) -> Result<Invoice, ActionError> {
        Ok(Invoice::default())
    }
    async fn save(&self, _: Invoice, _: &RequestContext) -> Result<(), ActionError> {
        unreachable!("it is read-only")
    }
    fn read_only(&self) -> bool {
        true
    }
}

#[tokio::test]
async fn a_read_only_view_is_never_edited() {
    let answer = ask(json!({"route": "/locked"})).await;
    assert!(button(&answer, "edit").is_none());
    for body in [json!({"route": "/locked/edit"}), json!({"route": "/locked", "actionId": "edit"}), json!({"route": "/locked", "actionId": "save"})] {
        assert_eq!(ask(body).await["refused"], true);
    }
}

#[ui("/rooms", title = "Rooms")]
#[derive(Default)]
struct Rooms;
impl CollectionDetail for Rooms {
    type Row = u32;
    async fn rows(&self, search: &str, _: &RequestContext) -> Result<Vec<u32>, ActionError> {
        Ok((1..4).filter(|n| n.to_string().contains(search)).collect())
    }
    fn id_of(&self, row: &u32) -> String {
        row.to_string()
    }
    fn title_of(&self, row: &u32) -> String {
        format!("Room {row}")
    }
    fn detail(&self, row: &u32) -> Component {
        Text::new(format!("The view from {row}")).into()
    }
}

#[tokio::test]
async fn the_address_says_what_is_selected() {
    let shows = |answer: &Value, text: &str| find(answer, &|v| v["text"] == text).is_some();
    assert!(shows(&ask(json!({"route": "/rooms?item=2"})).await, "The view from 2"));
    let answer = ask(json!({"route": "/rooms?x=1&item=2", "actionId": "view", "parameters": {"id": 3}})).await;
    assert!(shows(&answer, "The view from 3"));
    assert_eq!(answer["commands"][0]["data"], "/rooms?x=1&item=3");
    let answer = ask(json!({"route": "/rooms", "actionId": "search", "componentState": {"search": "2"}})).await;
    assert_eq!(answer["fragments"][0]["data"]["collection"]["page"]["totalElements"], 1);
    assert!(answer["fragments"][0].get("component").is_none());
    assert_eq!(ask(json!({"route": "/rooms", "actionId": "drop"})).await["refused"], true);
}

#[ui("/board", title = "Board")]
struct Board {
    public: Component,
    #[field(eyes_only(roles = ["finance"]))]
    margin: Component,
}
impl Default for Board {
    fn default() -> Self {
        Self { public: MetricCard::new("Occupancy", "87%").into(), margin: MetricCard::new("Margin", "31%").into() }
    }
}

#[tokio::test]
async fn a_dashboard_leaves_out_what_the_caller_may_not_see() {
    let answer = ask(json!({"route": "/board"})).await.to_string();
    assert!(answer.contains("87%") && !answer.contains("31%"));
}

// Each test has a thread of its own.
thread_local! {
    static DRAFTS: std::cell::RefCell<Vec<(String, u8)>> = const { std::cell::RefCell::new(vec![]) };
    static CLOSE: std::cell::Cell<Option<&'static str>> = const { std::cell::Cell::new(None) };
}

#[ui("/onboarding")]
#[derive(Default)]
struct Onboarding {
    #[field(required, step = 1)]
    name: String,
    #[field(required, step = 2)]
    age: u8,
    #[field(step = 3)]
    notes: String,
}
impl Wizard for Onboarding {}
impl Draftable for Onboarding {
    async fn save_draft(&self) -> Result<Effect, ActionError> {
        DRAFTS.with_borrow_mut(|d| d.push((self.name.clone(), self.age)));
        Ok(if self.name == "full" { Message::error("The disk is full").into() } else { Effect::None })
    }
    fn close_draft(&self) -> Effect {
        match CLOSE.get() {
            Some(route) if route.starts_with('/') => Effect::navigate(route),
            Some(text) => Message::info(text).into(),
            None => Effect::None,
        }
    }
    async fn resume_step(&self) -> Result<Option<i64>, ActionError> {
        Ok(DRAFTS.with_borrow(|d| d.last().map(|(name, _)| if name == "far" { 9 } else { 2 })))
    }
}

#[ui("/shut")]
#[derive(Default)]
struct Shut {
    #[field(step = 1)]
    name: String,
    #[field(step = 2)]
    email: String,
}
impl Wizard for Shut {}
impl Draftable for Shut {
    async fn save_draft(&self) -> Result<Effect, ActionError> {
        DRAFTS.with_borrow_mut(|d| d.push(("shut".into(), 0)));
        Ok(Effect::None)
    }
    fn save_draft_button(&self) -> Offer {
        Offer::Disabled
    }
    fn save_and_close_button(&self) -> Offer {
        Offer::Off
    }
}

async fn draft(route: &str, action: &str, state: Value) -> Value {
    ask(json!({"route": route, "actionId": action, "componentState": state})).await
}
fn kinds(answer: &Value) -> Vec<(&str, &Value)> {
    answer["commands"].as_array().unwrap().iter().map(|c| (c["type"].as_str().unwrap(), &c["data"])).collect()
}

#[tokio::test]
async fn a_draft_is_kept_as_it_is() {
    let drawn = ask(json!({"route": "/onboarding"})).await;
    assert_eq!((&button(&drawn, "saveDraft").unwrap()["label"], &button(&drawn, "saveAndClose").unwrap()["label"]), (&json!("Save"), &json!("Save and close")));
    let ids = drawn["fragments"][0]["component"]["actions"].as_array().unwrap().iter().map(|a| a["id"].as_str().unwrap()).collect::<Vec<_>>();
    assert_eq!(ids, ["next", "skip", "saveDraft", "saveAndClose", "back"]);
    assert!(button(&ask(json!({"route": "/booking"})).await, "saveDraft").is_none());
    let saved = draft("/onboarding", "saveDraft", json!({"__step": 1})).await;
    assert_eq!((&saved["messages"][0]["text"], kinds(&saved)), (&json!("Draft saved"), vec![]));
    assert_eq!(DRAFTS.take(), [(String::new(), 0)]);
    // 300 is no `u8`: kept, it would be another number.
    let lost = draft("/onboarding", "saveDraft", json!({"__step": 2, "name": "Ann", "age": 300})).await;
    assert!(lost["messages"][0]["text"].as_str().unwrap().contains("age") && DRAFTS.take().is_empty());
}

#[tokio::test]
async fn a_draft_is_left_where_its_wizard_says() {
    let nothing = Value::Null;
    for (close, route) in [(None, "/"), (Some("/people"), "/people")] {
        CLOSE.set(close);
        let left = draft("/onboarding", "saveAndClose", json!({"__step": 1, "name": "Ann"})).await;
        assert_eq!(kinds(&left), [("MarkAsClean", &nothing), ("NavigateTo", &json!(route))]);
    }
    CLOSE.set(Some("Kept for later"));
    let left = draft("/onboarding", "saveAndClose", json!({"__step": 1})).await;
    assert_eq!((left["messages"].as_array().unwrap().len(), &left["messages"][0]["text"]), (1, &json!("Kept for later")));
    // It was not kept: the user stays with what they wrote.
    let stays = draft("/onboarding", "saveAndClose", json!({"__step": 1, "name": "full"})).await;
    assert_eq!((&stays["messages"][0]["text"], kinds(&stays)), (&json!("The disk is full"), vec![]));
}

#[tokio::test]
async fn a_draft_is_taken_up_where_it_was_left() {
    let at = |answer: &Value| answer["fragments"][0]["state"]["__step"].clone();
    assert_eq!(at(&draft("/onboarding", "", json!({})).await), 1);
    draft("/onboarding", "saveDraft", json!({"__step": 2, "name": "Ann"})).await;
    assert_eq!(at(&draft("/onboarding", "", json!({})).await), 2);
    assert_eq!(at(&draft("/onboarding", "", json!({"__step": 1})).await), 1);
    DRAFTS.with_borrow_mut(|d| d.push(("far".into(), 0)));
    assert_eq!(at(&draft("/onboarding", "", json!({})).await), 1);
}

#[tokio::test]
async fn a_draft_that_is_not_offered_is_not_kept() {
    let drawn = ask(json!({"route": "/shut"})).await;
    assert_eq!(button(&drawn, "saveDraft").unwrap()["disabled"], true);
    assert!(button(&drawn, "saveAndClose").is_none());
    for action in ["saveDraft", "saveAndClose"] {
        draft("/shut", action, json!({"__step": 1})).await;
    }
    assert!(DRAFTS.take().is_empty());
}
