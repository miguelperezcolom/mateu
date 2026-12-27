//! What a caller may see, change and run, and what an answer is when the request is not what it should be.

use mateu::prelude::*;
use mateu::{ActionError, Forbidden};
use serde_json::{Value, json};

macro_rules! fresh {
    ($page:ident { $($field:ident = $value:expr),* $(,)? }) => {
        impl Default for $page {
            fn default() -> Self {
                Self { $($field: ($value).into()),* }
            }
        }
    };
}

#[model]
struct Line {
    #[field(label = "Product")]
    product: String,
    #[field(read_only)]
    price: i64,
    quantity: u8,
}
fresh!(Line { product = "", price = 7, quantity = 1u8 });

#[ui("/orders/:id", title = "Order")]
struct Order {
    id: String,
    customer: String,
    #[field(read_only)]
    total: i64,
    #[field(eyes_only(roles = ["hr"]))]
    margin: i64,
    #[field(read_only_unless(roles = ["manager"]))]
    discount: i64,
    closed: bool,
    #[field(hidden = "!state.closed")]
    reason: Option<String>,
    lines: Vec<Line>,
    #[field(tab("Address", load = "ON_OPEN"))]
    address: Address,
}
fresh!(Order {
    id = "",
    customer = "Ada",
    total = 100,
    margin = 40,
    discount = 0,
    closed = false,
    reason = None::<String>,
    lines = [],
    address = Address::default(),
});

#[model]
struct Address {
    street: String,
}
fresh!(Address { street = "Mayor 1" });

#[actions]
impl Address {
    #[button]
    fn check(&self) -> Message {
        Message::new(format!("checked {}", self.street))
    }
}

#[actions]
impl Order {
    #[action]
    fn show(&self) -> String {
        let lines: Vec<_> = self.lines.iter().map(|l| format!("{}x{}@{}", l.quantity, l.product, l.price)).collect();
        format!("{} {} total={} margin={} discount={} [{}]", self.id, self.customer, self.total, self.margin, self.discount, lines.join(","))
    }
    #[button]
    fn save(&self) -> Message {
        Message::new("saved")
    }
    #[action]
    #[eyes_only(roles = ["hr"])]
    fn fire(&self) -> Message {
        Message::new("fired")
    }
    #[action]
    #[disabled_unless(roles = ["manager"])]
    fn approve(&self, who: Option<Identity>) -> Message {
        Message::new(format!("approved by {}", who.map(|w| w.name).unwrap_or_default()))
    }
    #[action]
    fn archive(&self) -> Message {
        Message::new("archived")
    }
    #[button(enabled_when = "state.total > 500", disabled_reason = "Only ${state.total}")]
    fn ship(&self) -> Message {
        Message::new("shipped")
    }
    #[action]
    fn refuse(&self) -> Result<(), UserError> {
        Err(UserError::new("Not today"))
    }
    #[action]
    async fn fail(&self) -> Result<Message, ActionError> {
        let n: i32 = "x".parse()?;
        Ok(Message::new(n.to_string()))
    }
    #[action]
    fn blow_up(&self) {
        panic!("secret detail");
    }
}

impl Page for Order {
    fn is_read_only(&self, field: &str) -> bool {
        field == "customer" && self.closed
    }
    fn is_disabled(&self, member: &str) -> bool {
        member == "archive"
    }
}

/// A type inside itself.
#[model]
#[derive(Default)]
struct Branch {
    name: String,
    inner: Option<Box<Branch>>,
    leaves: Vec<Branch>,
}

#[ui("/tree", title = "Tree")]
#[derive(Default)]
struct Tree {
    root: Branch,
}

#[actions]
impl Tree {
    #[action]
    fn depth(&self) -> String {
        let mut depth = 0;
        let mut at = &self.root;
        while let Some(inner) = &at.inner {
            depth += 1;
            at = inner;
        }
        format!("depth {depth}")
    }
}

#[ui("/vault", title = "Vault", eyes_only(roles = ["hr"]))]
#[derive(Default)]
struct Vault {
    secret: String,
}

fn server() -> Mateu {
    Mateu::new().page::<Order>().page::<Tree>().page::<Vault>().secret("a test").log(|_| {}).build().unwrap()
}

fn who(roles: &[&str]) -> RequestContext {
    RequestContext { identity: Some(Identity::named("ada").roles(roles.iter().copied())), correlation_id: "ref1".into(), ..RequestContext::default() }
}

async fn ask(body: Value, context: &RequestContext) -> Result<Value, Forbidden> {
    server().answer(&body, context).await
}

async fn open(context: &RequestContext) -> Value {
    ask(json!({"route": "/orders/7", "consumedRoute": ""}), context).await.unwrap()
}

/// The state a page is sent with.
fn state(answer: &Value) -> Value {
    let fragment = &answer["fragments"][0];
    if fragment["state"].is_object() { fragment["state"].clone() } else { fragment["component"]["initialData"].clone() }
}

async fn run(action: &str, state: Value, context: &RequestContext) -> String {
    let body = json!({"route": "/orders/7", "serverSideType": "Order", "actionId": action, "componentState": state});
    match ask(body, context).await {
        Err(_) => "forbidden".into(),
        Ok(answer) => answer["messages"][0]["text"].as_str().map_or_else(|| answer.to_string(), String::from),
    }
}

fn with(mut state: Value, changes: Value) -> Value {
    for (key, value) in changes.as_object().unwrap() {
        state[key] = value.clone();
    }
    state
}

#[tokio::test]
async fn what_the_caller_may_not_see_is_neither_sent_nor_read() {
    let answer = open(&who(&[])).await;
    assert!(!answer.to_string().contains("margin"), "{answer}");
    assert_eq!(run("show", with(state(&answer), json!({"margin": 1})), &who(&[])).await, "7 Ada total=100 margin=40 discount=0 []");
    let hr = who(&["hr"]);
    let answer = open(&hr).await;
    assert_eq!(state(&answer)["margin"], 40);
    assert_eq!(run("show", with(state(&answer), json!({"margin": 1})), &hr).await, "7 Ada total=100 margin=1 discount=0 []");
}

#[tokio::test]
async fn what_the_caller_may_not_change_keeps_the_value_they_were_sent() {
    let changes = json!({"total": 1, "discount": 90, "id": "8", "customer": "Eve"});
    let sent = state(&open(&who(&[])).await);
    assert_eq!(run("show", with(sent.clone(), changes.clone()), &who(&[])).await, "7 Eve total=100 margin=40 discount=0 []");
    let manager = who(&["manager"]);
    let sent = state(&open(&manager).await);
    assert_eq!(run("show", with(sent, changes), &manager).await, "7 Eve total=100 margin=40 discount=90 []");
}

#[tokio::test]
async fn a_seal_is_of_one_page_one_record_and_one_caller() {
    let seal = |route: &'static str, context: RequestContext| async move {
        state(&ask(json!({"route": route, "consumedRoute": ""}), &context).await.unwrap())["_pageSeal"].as_str().unwrap().to_string()
    };
    let own = seal("/orders/7", who(&[])).await;
    assert_eq!(own, seal("/orders/7", who(&[])).await);
    assert_ne!(own, seal("/orders/8", who(&[])).await);
    assert_ne!(own, seal("/orders/7", RequestContext { identity: Some(Identity::named("eve")), ..RequestContext::default() }).await);
    let (payload, signature) = own.split_once('.').unwrap();
    for forged in [String::new(), "x".into(), ".".into(), payload.into(), format!("{payload}."), format!("{payload}.AAAA"), format!("A{payload}.{signature}")] {
        assert_eq!(run("show", json!({"_pageSeal": forged, "total": 1}), &who(&[])).await, "7 Ada total=100 margin=40 discount=0 []");
    }
}

#[tokio::test]
async fn a_field_the_page_locks_is_locked_with_what_the_page_knows() {
    let answer = run("show", json!({"closed": true, "customer": "Eve"}), &who(&[])).await;
    assert_eq!(answer, "7 Ada total=100 margin=40 discount=0 []");
}

#[tokio::test]
async fn an_action_that_is_not_declared_or_not_allowed_does_not_run() {
    let anybody = who(&[]);
    for action in
        ["title", "is_read_only", "nope", "fire", "approve", "fieldaction-total-show", "nested-form-action-", "nested-form-action-address-nope", "search-total"]
    {
        assert_eq!(run(action, json!({}), &anybody).await, "forbidden", "{action}");
    }
    assert_eq!(run("fire", json!({}), &who(&["hr"])).await, "fired");
    assert_eq!(run("approve", json!({}), &who(&["manager"])).await, "approved by ada");
    assert_eq!(run("archive", json!({}), &anybody).await, "This action is not available.");
    assert_eq!(run("ship", json!({"total": 900}), &anybody).await, "Only 100");
    assert_eq!(run("nested-form-action-address-check", json!({"address-street": "Sol"}), &anybody).await, "checked Sol");
}

#[tokio::test]
async fn a_page_that_is_not_for_the_caller_is_refused_by_any_of_its_names() {
    for body in [json!({"route": "/vault", "consumedRoute": ""}), json!({"serverSideType": "Vault"}), json!({"serverSideType": "Vault", "route": "/orders/7"})]
    {
        assert!(ask(body.clone(), &who(&[])).await.is_err(), "{body}");
        assert!(ask(body.clone(), &RequestContext::default()).await.is_err(), "{body}");
        assert!(ask(body, &who(&["hr"])).await.is_ok());
    }
}

#[tokio::test]
async fn a_failure_says_what_is_for_the_user_and_nothing_else() {
    let anybody = who(&[]);
    assert_eq!(run("refuse", json!({}), &anybody).await, "Not today");
    for action in ["fail", "blowUp"] {
        assert_eq!(run(action, json!({}), &anybody).await, "An unexpected error occurred. Reference: ref1", "{action}");
    }
}

#[tokio::test]
async fn a_number_that_cannot_be_read_is_not_saved_as_another() {
    let anybody = who(&["manager"]);
    let said = run("save", json!({"discount": "", "lines": [{"product": "a", "quantity": 300}, {"product": "b", "quantity": null}]}), &anybody).await;
    assert!(said.contains("Discount: Cannot be empty"), "{said}");
    assert!(said.contains("Lines 1 · Quantity: Not a valid value"), "{said}");
    assert!(said.contains("Lines 2 · Quantity: Cannot be empty"), "{said}");
    assert_eq!(run("save", json!({"discount": "5", "lines": [{"product": "a", "quantity": 3}]}), &anybody).await, "saved");
}

#[tokio::test]
async fn a_locked_column_of_a_row_keeps_its_value() {
    let said = run("show", json!({"lines": [{"product": "a", "quantity": 2, "price": 1, "_rowNumber": 0}]}), &who(&[])).await;
    assert_eq!(said, "7 Ada total=100 margin=40 discount=0 [2xa@7]");
}

#[tokio::test]
async fn a_tab_that_loads_on_its_own_is_a_page_of_its_own() {
    let level = |route: &'static str| async move { ask(json!({"route": route, "consumedRoute": route}), &RequestContext::default()).await };
    assert_eq!(state(&level("/_level/Order/address").await.unwrap())["street"], "Mayor 1");
    for route in ["/_level/Order/nope", "/_level/Order/total", "/_level/Order/margin", "/_level/Nope/address", "/_level/Vault/secret"] {
        assert!(level(route).await.is_err(), "{route}");
    }
}

#[tokio::test]
async fn a_type_inside_itself_ends() {
    let answer = ask(json!({"route": "/tree", "consumedRoute": ""}), &RequestContext::default()).await.unwrap();
    assert!(answer["fragments"][0]["component"].is_object());
    let mut inner = json!({"name": "last"});
    for _ in 0..60 {
        inner = json!({"name": "x", "inner": inner, "leaves": [{"leaves": [{"name": "y"}]}]});
    }
    let body = json!({"serverSideType": "Tree", "actionId": "depth", "componentState": {"root": inner}});
    let said = ask(body, &RequestContext::default()).await.unwrap()["messages"][0]["text"].to_string();
    assert!(said.contains("depth 1"), "{said}");
}

/// Whatever comes, the answer is a page, an error for the user or a refusal: never a panic (it would say "unexpected").
#[tokio::test]
async fn a_request_of_any_shape_is_answered() {
    let odd = [json!(null), json!(true), json!(-1), json!(1e300), json!("x"), json!("../../etc"), json!([[]]), json!({"a": {"b": []}}), json!("é%F0%9F\u{0}")];
    let names = ["route", "consumedRoute", "actionId", "serverSideType", "componentState", "appState", "parameters", "origin", "initiatorComponentId"];
    let fields =
        ["id", "customer", "total", "closed", "lines", "address", "address-street", "_pageSeal", "_islands", "lines_selected_items", "crud_selected_items"];
    let server = server();
    let valid = json!({"route": "/orders/7", "serverSideType": "Order", "actionId": "show", "componentState": {}});
    let mut bodies: Vec<Value> = odd.to_vec();
    for value in &odd {
        bodies.extend(names.iter().map(|name| with(valid.clone(), json!({ *name: value }))));
        for field in fields {
            for action in ["show", "save", "ship", "search-customer", "lines_add", "lines_remove", "lines_move-up"] {
                bodies.push(with(valid.clone(), json!({"actionId": action, "componentState": { field: value, "discount": 1 }})));
                bodies.push(with(
                    valid.clone(),
                    json!({"actionId": action, "componentState": {"lines": [{ field: value, "_rowNumber": value, "_initial": value }]}}),
                ));
            }
        }
    }
    for body in bodies {
        if let Ok(answer) = server.answer(&body, &RequestContext::default()).await {
            assert!(!answer.to_string().contains("unexpected error"), "{body} → {answer}");
        }
    }
}

#[test]
fn an_answer_can_be_waited_for_on_another_thread() {
    fn is_send<T: Send>(_: T) {}
    let (server, context) = (server(), RequestContext::default());
    is_send(server.answer(&Value::Null, &context));
}
