//! Actions that wait until the user confirms who they are: nothing runs before, and it runs once after, whatever way it
//! is asked for.

use mateu::Route;
use mateu::context::Identity as Who;
use mateu::definitions::Fetched;
use mateu::export::ExportFormat;
use mateu::prelude::*;
use mateu::rest::{RestCall, RestSource};
use mateu::step_up::{StepUpInput, StepUpProvider, Totp, TotpSecrets};
use serde_json::{Value, json};
use std::cell::RefCell;
use std::time::{SystemTime, UNIX_EPOCH};

// Each test has a thread of its own.
thread_local! {
    static RAN: RefCell<Vec<&'static str>> = const { RefCell::new(vec![]) };
}
fn did(what: &'static str) {
    RAN.with_borrow_mut(|ran| ran.push(what));
}
fn ran() -> Vec<&'static str> {
    RAN.take()
}

#[model]
#[derive(Default, Clone)]
struct Item {
    id: String,
    #[field(group_by)]
    name: String,
}

macro_rules! crud {
    ($name:ident) => {
        impl Crud for $name {
            type Row = Item;
            async fn fetch(&self, _: &str) -> Result<Vec<Item>, ActionError> {
                Ok(vec![Item { id: "1".into(), name: "a".into() }])
            }
            async fn get(&self, id: &str) -> Result<Option<Item>, ActionError> {
                Ok((id == "1").then(|| Item { id: "1".into(), name: "a".into() }))
            }
            async fn save(&self, _: Item) -> Result<(), ActionError> {
                did("save");
                Ok(())
            }
            async fn delete(&self, _: &str) -> Result<(), ActionError> {
                did("delete");
                Ok(())
            }
            fn look(&self) -> ListLook {
                ListLook { exports: vec![ExportFormat::Csv], ..ListLook::default() }
            }
        }
    };
}

#[ui("/saves", step_up(actions = ["save"]))]
#[derive(Default)]
struct Saves {}
crud!(Saves);
#[ui("/creates", step_up(actions = ["create"]))]
#[derive(Default)]
struct Creates {}
crud!(Creates);
#[ui("/drawer", edit_in_drawer, step_up(actions = ["save", "create"]))]
#[derive(Default)]
struct InDrawer {}
crud!(InDrawer);
#[ui("/rows", step_up(actions = ["delete", "bulk", "one", "export-csv", "call"]))]
#[derive(Default)]
struct Rows {}
crud!(Rows);
#[actions]
impl Rows {
    #[list_toolbar_button]
    fn bulk(&self) {
        did("bulk")
    }
    #[group_action("Group")]
    #[step_up]
    fn group(&self) {
        did("group")
    }
    #[view_toolbar_button]
    fn one(&self) {
        did("one")
    }
    #[list_toolbar_button]
    #[rest_action(url = "https://example.com/rows", proxy = true)]
    fn call(&self) {}
}

#[model(step_up(actions = ["wipe", "pay"]))]
#[derive(Default)]
struct Inner {
    x: String,
}
#[actions]
impl Inner {
    #[button]
    fn wipe(&self) {
        did("wipe")
    }
    #[button]
    #[rest_action(url = "https://example.com/pay", proxy = true)]
    fn pay(&self) {}
}
#[ui("/page")]
#[derive(Default)]
struct Page_ {
    #[field(field_action("look_at", "Look", "search"))]
    code: String,
    inner: Inner,
}
#[actions]
impl Page_ {
    #[handler]
    #[step_up]
    fn look_at(&self) {
        did("field")
    }
    #[button]
    #[step_up(max_age_seconds = 60, method = "ok")]
    fn press(&self) -> Message {
        did("button");
        Message::success("Paid")
    }
    #[toolbar]
    #[step_up]
    fn tool(&self) {
        did("toolbar")
    }
    #[button]
    fn calls(&self) {
        did("before");
        self.press();
    }
    #[button]
    #[step_up]
    #[rest_action("open", proxy = true)]
    fn pay(&self) {}
    #[button]
    #[rest_action("held")]
    fn of_a_source(&self) {}
    #[button]
    #[step_up(method = "nobody")]
    fn stuck(&self) {
        did("stuck")
    }
}

#[ui("/offer", step_up(actions = ["save"]))]
#[derive(Default)]
struct Offer_ {}
impl EditableView for Offer_ {
    type Record = Item;
    async fn load(&self, _: &RequestContext) -> Result<Item, ActionError> {
        Ok(Item { id: "o".into(), name: "x".into() })
    }
    async fn save(&self, _: Item, _: &RequestContext) -> Result<(), ActionError> {
        did("offer");
        Ok(())
    }
}

#[ui("/signup", step_up(actions = ["done", "save_draft"]))]
#[derive(Default)]
struct Signup {
    #[field(step = 1)]
    a: String,
    #[field(step = 2)]
    b: String,
}
impl Wizard for Signup {}
impl Draftable for Signup {
    async fn save_draft(&self) -> Result<Effect, ActionError> {
        did("draft");
        Ok(Effect::None)
    }
}
#[actions]
impl Signup {
    #[wizard_completion("Finish", available_from_step = 1)]
    fn done(&self) {
        did("done")
    }
}
#[ui("/plain", step_up(actions = ["finish"]))]
#[derive(Default)]
struct Plain {
    #[field(step = 1)]
    a: String,
}
impl Wizard for Plain {
    fn finish(&mut self) -> Result<Effect, ActionError> {
        did("finish");
        Ok(Effect::None)
    }
}

/// `yes` confirms.
struct Asks;
impl StepUpProvider for Asks {
    fn method(&self) -> &str {
        "ok"
    }
    fn input(&self) -> StepUpInput {
        StepUpInput::Text
    }
    fn prompt(&self, caller: &Who) -> Option<String> {
        Some(format!("Is it you, {}?", caller.name))
    }
    fn verify<'a>(&'a self, response: &'a str, _: &'a Who) -> mateu::Pending<'a, bool> {
        Box::pin(async move { Ok(response == "yes") })
    }
}

fn app() -> Mateu {
    let app = Mateu::new().page::<Saves>().page::<Creates>().page::<InDrawer>().page::<Rows>().page::<Page_>().page::<Offer_>().page::<Signup>();
    let held = RestSource { step_up: Some(mateu::meta::StepUp::default()), ..RestSource::new("held", RestCall::get("https://example.com/held")) };
    let fetch = |_| {
        did("rest");
        async { Ok(Fetched { status: 200, body: "{}".into() }) }
    };
    app.page::<Plain>()
        .rest_source(RestSource::new("open", RestCall::get("https://example.com/open")))
        .rest_source(held)
        .fetcher(fetch)
        .step_up_provider(Asks)
        .step_up_secret("k")
        .log(|_| {})
        .build()
        .unwrap()
}

fn who(name: &str) -> RequestContext {
    RequestContext { identity: (!name.is_empty()).then(|| Identity::named(name)), ..RequestContext::default() }
}
async fn send(app: &Mateu, rq: &Value, proof: Option<&str>) -> Value {
    app.answer(rq, &RequestContext { step_up_proof: proof.map(String::from), ..who("ana") }).await.unwrap()
}
fn held(answer: &Value) -> bool {
    answer["commands"][0]["type"] == "StepUpRequired"
}
async fn verified(app: &Mateu, question: &Value, response: &str, request: &RequestContext) -> Value {
    let parameters = json!({"challenge": question["commands"][0]["data"]["challenge"], "response": response});
    let answer = app.answer(&json!({"route": "/page", "actionId": "_step-up-verify", "parameters": parameters}), request).await.unwrap();
    answer["fragments"][0]["data"]["_stepUp"].clone()
}
async fn proof(app: &Mateu, question: &Value) -> String {
    verified(app, question, "yes", &who("ana")).await["proof"].as_str().unwrap().into()
}

#[tokio::test]
async fn whatever_way_it_is_asked_for() {
    let on = |kind: &str, route: &str, action: &str, state: Value, parameters: Value| json!({"route": route, "serverSideType": kind, "actionId": action, "componentState": state, "parameters": parameters});
    let none = || json!({});
    let rest = |id: &str| json!({"_sourceKind": "action", "_sourceId": id});
    let row = json!({"id": "1", "name": "b"});
    let chosen = json!({"crud_selected_items": [row]});
    let in_drawer = |id: &str| json!({"id": id, "name": "b", "_inDrawer": true, "_crudEditId": id});
    let app = app();
    let paths = [
        (on("Page_", "/page", "press", none(), none()), "button"),
        (on("Page_", "/page", "tool", none(), none()), "toolbar"),
        (on("Page_", "/page", "fieldaction-code-lookAt", none(), none()), "field"),
        (on("Page_", "/page", "nested-form-action-inner-wipe", none(), none()), "wipe"),
        (on("Page_", "/page", "__restfetch__", none(), rest("pay")), "rest"),
        (on("Page_", "/page", "__restfetch__", none(), rest("ofASource")), "rest"),
        (on("Page_", "/page", "__restfetch__", none(), rest("nested-form-action-inner-pay")), "rest"),
        (on("Saves", "/saves/1/edit", "save", row.clone(), none()), "save"),
        (on("Saves", "/saves/1/edit", "create", row.clone(), none()), "save"),
        (on("Creates", "/creates/new", "create", json!({"id": "2", "name": "b"}), none()), "save"),
        (on("Creates", "/creates/new", "save", json!({"id": "2", "name": "b"}), none()), "save"),
        (on("InDrawer", "/drawer", "create", in_drawer("2"), none()), "save"),
        (on("Rows", "/rows", "delete", chosen.clone(), none()), "delete"),
        (on("Rows", "/rows/1/view", "delete", row.clone(), none()), "delete"),
        (on("Rows", "/rows", "action-on-row-bulk", chosen.clone(), none()), "bulk"),
        (on("Rows", "/rows", "action-on-row-group", none(), json!({"_groupValue": "a"})), "group"),
        (on("Rows", "/rows/1/view", "action-on-view-one", row.clone(), none()), "one"),
        (on("Rows", "/rows", "__restfetch__", chosen, rest("call")), "rest"),
        (on("Offer_", "/offer/edit", "save", json!({"name": "y"}), none()), "offer"),
        (on("Signup", "/signup", "done", json!({"__step": 1}), none()), "done"),
        (on("Signup", "/signup", "saveDraft", json!({"__step": 1}), none()), "draft"),
        (on("Signup", "/signup", "saveAndClose", json!({"__step": 1}), none()), "draft"),
        (on("Plain", "/plain", "next", json!({"__step": 1}), none()), "finish"),
    ];
    for (rq, what) in paths {
        let first = send(&app, &rq, None).await;
        assert!(held(&first), "{rq} answered {first}");
        assert_eq!(ran(), [""; 0], "{rq}");
        let second = send(&app, &rq, Some(&proof(&app, &first).await)).await;
        assert!(!held(&second), "{rq}");
        assert_eq!(ran(), [what], "{rq} answered {second}");
    }
    let file = on("Rows", "/rows", "export-csv", none(), none());
    let first = send(&app, &file, None).await;
    assert!(held(&first) && send(&app, &file, Some(&proof(&app, &first).await)).await["commands"][0]["type"] == "DownloadFile");
    // What it calls does not wait, and what nobody names neither.
    assert!(!held(&send(&app, &on("Page_", "/page", "calls", none(), none()), None).await));
    assert!(!held(&send(&app, &on("Saves", "/saves/1/view", "delete", row, none()), None).await));
    assert_eq!(ran(), ["before", "button", "delete"]);
}

#[tokio::test]
async fn a_proof_is_of_one_action_of_one_user() {
    let app = app();
    let press = json!({"route": "/page", "serverSideType": "Page_", "actionId": "press", "componentState": {"code": "1"}});
    let question = send(&app, &press, None).await;
    let data = &question["commands"][0]["data"];
    assert_eq!(
        (&data["method"], &data["input"], &data["prompt"], &data["actionId"]),
        (&json!("ok"), &json!("text"), &json!("Is it you, ana?"), &json!("press"))
    );
    assert_eq!((&question["messages"][0]["variant"], &question["messages"][0]["title"]), (&json!("warning"), &json!("Confirm it's you")));
    let good = proof(&app, &question).await;
    let mut other = press.clone();
    other["componentState"]["code"] = "2".into();
    let mut tool = press.clone();
    tool["actionId"] = "tool".into();
    for rq in [&other, &tool] {
        assert!(held(&send(&app, rq, Some(&good)).await));
    }
    let luis = RequestContext { step_up_proof: Some(good.clone()), ..who("luis") };
    assert!(held(&app.answer(&press, &luis).await.unwrap()));
    assert!(held(&send(&app, &press, Some(data["challenge"].as_str().unwrap())).await), "the question is no proof");
    assert_eq!(verified(&app, &question, "yes", &who("luis")).await["error"], "This confirmation has expired. Try the action again.");
    assert_eq!(ran(), [""; 0]);
    assert!(!held(&send(&app, &press, Some(&good)).await));
    assert!(held(&send(&app, &press, Some(&good)).await), "it is used once");
    assert_eq!(ran(), ["button"]);
    assert!(app.answer(&press, &who("")).await.is_err() && ran().is_empty());
}

#[tokio::test]
async fn wrong_answers_are_counted() {
    let app = app();
    let press = json!({"route": "/page", "serverSideType": "Page_", "actionId": "press"});
    let question = send(&app, &press, None).await;
    for _ in 0..5 {
        assert_eq!(verified(&app, &question, "no", &who("ana")).await, json!({"error": "That did not confirm it's you. Try again."}));
    }
    assert_eq!(verified(&app, &question, "yes", &who("ana")).await, json!({"error": "Too many attempts. Wait a few minutes and try again."}));
    let stuck = send(&app, &json!({"route": "/page", "serverSideType": "Page_", "actionId": "stuck"}), None).await;
    assert!(stuck["messages"][0]["text"].as_str().unwrap().contains("offers no way") && ran().is_empty());
}

#[tokio::test]
async fn an_action_that_waits_leaves_its_key() {
    let app = app();
    let press = json!({"route": "/page", "serverSideType": "Page_", "actionId": "press"});
    let with = |proof: Option<String>| RequestContext { step_up_proof: proof, idempotency_key: Some("key-12345678".into()), ..who("ana") };
    let first = app.answer(&press, &with(None)).await.unwrap();
    let second = app.answer(&press, &with(Some(proof(&app, &first).await))).await.unwrap();
    assert_eq!((second["messages"][0]["text"].as_str(), ran()), (Some("Paid"), vec!["button"]));
}

struct Phone;
impl TotpSecrets for Phone {
    fn secret_of<'a>(&'a self, caller: &'a Who) -> mateu::Pending<'a, Option<String>> {
        Box::pin(async move { Ok((caller.name == "ana").then(|| "JBSWY3DPEHPK3PXP".into())) })
    }
}

#[ui("/safe")]
#[derive(Default)]
struct Safe {}
#[actions]
impl Safe {
    #[button]
    #[step_up]
    fn open_it(&self) {
        did("open")
    }
}

#[tokio::test]
async fn the_code_of_a_phone_confirms() {
    let app = Mateu::new().page::<Safe>().totp_secrets(Phone).log(|_| {}).build().unwrap();
    let rq = json!({"route": "/safe", "actionId": "openIt"});
    let question = send(&app, &rq, None).await;
    assert_eq!((&question["commands"][0]["data"]["method"], &question["commands"][0]["data"]["input"]), (&json!("totp"), &json!("code")));
    let code = Totp::code("JBSWY3DPEHPK3PXP", SystemTime::now().duration_since(UNIX_EPOCH).unwrap().as_secs()).unwrap();
    let proof = verified(&app, &question, &code, &who("ana")).await["proof"].as_str().map(String::from);
    assert!(!held(&send(&app, &rq, proof.as_deref()).await) && ran() == ["open"]);
    assert!(verified(&app, &question, &code, &who("ana")).await["error"].is_string(), "a code counts once");
}

#[test]
fn one_that_would_not_wait_is_said_when_it_starts() {
    #[ui("/direct")]
    #[derive(Default)]
    struct Direct {}
    #[actions]
    impl Direct {
        #[button]
        #[step_up]
        #[rest_action(url = "/pay")]
        fn pay(&self) {}
    }
    #[ui("/unknown", step_up(actions = ["savve"]))]
    #[derive(Default)]
    struct Unknown {}
    let why = |app: mateu::MateuBuilder| app.log(|_| {}).build().unwrap_err().0;
    assert!(why(Mateu::new().page::<Direct>()).contains("Direct.pay: step_up"));
    assert!(why(Mateu::new().page::<Unknown>()).contains("savve"));
    assert!(why(Mateu::new().step_up_provider(Asks).step_up_provider(Asks)).contains("'ok'"));
}

#[ui("/house")]
#[derive(Default)]
struct House {
    name: String,
    #[field(subresource)]
    rows: Rows,
    #[field(subresource, edit_in_drawer)]
    creates: Creates,
}

/// The first part of an answer that is of a type.
fn part_of<'v>(value: &'v Value, kind: &str) -> Option<&'v Value> {
    if value["type"] == "ServerSide" && value["serverSideType"] == kind {
        return Some(value);
    }
    match value {
        Value::Array(all) => all.iter().find_map(|v| part_of(v, kind)),
        Value::Object(all) => all.values().find_map(|v| part_of(v, kind)),
        _ => None,
    }
}

#[tokio::test]
async fn a_list_inside_a_page_waits_as_well() {
    let app = Mateu::new().page::<House>().step_up_provider(Asks).step_up_secret("k").log(|_| {}).build().unwrap();
    let page = send(&app, &json!({"route": "/house"}), None).await;
    let chosen = json!({"crud_selected_items": [{"id": "1"}]});
    let new = json!({"id": "2", "name": "b", "_inDrawer": true});
    for (kind, action, state, what) in
        [("Rows", "delete", &chosen, "delete"), ("Rows", "action-on-row-bulk", &chosen, "bulk"), ("Creates", "create", &new, "save")]
    {
        let list = part_of(&page, kind).unwrap();
        let mut held_by = list["initialData"].clone();
        held_by.as_object_mut().unwrap().extend(state.as_object().unwrap().clone());
        let rq = json!({"route": list["route"], "serverSideType": kind, "actionId": action, "componentState": held_by});
        let first = send(&app, &rq, None).await;
        assert!(held(&first) && ran().is_empty(), "{rq} answered {first}");
        let second = send(&app, &rq, Some(&proof(&app, &first).await)).await;
        assert_eq!(ran(), [what], "{rq} answered {second}");
    }
}

#[tokio::test]
async fn a_save_waits_before_its_form_is_looked_at_and_is_done_once_for_each_key() {
    let app = app();
    let save = json!({"route": "/offer/edit", "serverSideType": "Offer_", "actionId": "save", "componentState": {"name": "y"}});
    let with = |proof: Option<String>| RequestContext { step_up_proof: proof, idempotency_key: Some("key-12345678".into()), ..who("ana") };
    let first = app.answer(&save, &with(None)).await.unwrap();
    app.answer(&save, &with(Some(proof(&app, &first).await))).await.unwrap();
    let again = app.answer(&save, &with(None)).await.unwrap();
    app.answer(&save, &with(Some(proof(&app, &again).await))).await.unwrap();
    assert_eq!(ran(), ["offer"]);
    // It waits before anything is said of what the form has, as the form of a list.
    for (route, kind) in [("/offer/edit", "Offer_"), ("/saves/1/edit", "Saves")] {
        let wrong = json!({"route": route, "serverSideType": kind, "actionId": "save", "componentState": {"id": "1", "name": ["y"]}});
        assert!(held(&send(&app, &wrong, None).await), "{route}");
    }
}

#[ui("/desk", app)]
#[derive(Default)]
struct Desk {}

#[tokio::test]
async fn a_page_under_another_and_a_stream_wait_as_well() {
    use mateu::http::{Http, Request};
    let routes = Mateu::new()
        .page::<Desk>()
        .route(Route::to::<Desk>("desk"))
        .route(Route::to::<Page_>("desk/pay").under("desk"))
        .route(Route::to::<Saves>("desk/kept").under("desk"));
    let fetch = |_| {
        did("rest");
        async { Ok(Fetched { status: 200, body: "{}".into() }) }
    };
    let app = routes
        .fetcher(fetch)
        .rest_source(RestSource::new("open", RestCall::get("https://example.com/open")))
        .rest_source(RestSource::new("held", RestCall::get("https://example.com/held")));
    let http = Http::new(app.step_up_provider(Asks).step_up_secret("k").log(|_| {}).build().unwrap());
    let ask = async |leg: &str, body: &Value, proof: Option<&str>| {
        let mut headers = vec![("Content-Type".to_string(), "application/json".to_string())];
        headers.extend(proof.map(|proof| ("x-mateu-step-up".to_string(), proof.to_string())));
        let request = Request {
            method: "POST".into(),
            path: format!("/mateu/v3/{leg}/x"),
            headers,
            body: body.to_string().into(),
            identity: Some(Identity::named("ana")),
            ..Request::default()
        };
        let text = http.answer(request).await.text().to_string();
        serde_json::from_str::<Value>(text.trim_start_matches("data: ").trim()).unwrap()
    };
    let rest = json!({"_sourceKind": "action", "_sourceId": "pay"});
    for (route, consumed, kind, action, state, parameters, what) in [
        ("/desk/pay", "/desk", "Page_", "press", json!({}), json!({}), "button"),
        ("/pay", "/desk", "Page_", "press", json!({}), json!({}), "button"),
        ("/desk/pay", "/desk", "Page_", "__restfetch__", json!({}), rest.clone(), "rest"),
        ("/desk/kept/1/edit", "/desk", "Saves", "save", json!({"id": "1", "name": "b"}), json!({}), "save"),
    ] {
        for leg in ["sync", "sse"] {
            let body = json!({"route": route, "consumedRoute": consumed, "serverSideType": kind, "actionId": action, "componentState": state, "parameters": parameters});
            let first = ask(leg, &body, None).await;
            assert!(held(&first) && ran().is_empty(), "{leg} {body} answered {first}");
            let question = json!({"actionId": "_step-up-verify", "parameters": {"challenge": first["commands"][0]["data"]["challenge"], "response": "yes"}});
            let proof = ask("sync", &question, None).await["fragments"][0]["data"]["_stepUp"]["proof"].as_str().unwrap().to_string();
            let second = ask(leg, &body, Some(&proof)).await;
            assert_eq!(ran(), [what], "{leg} {body} answered {second}");
        }
    }
}
