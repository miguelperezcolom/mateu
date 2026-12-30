//! Calls to other servers written in code: what the browser knows of them, and what the server makes.

use mateu::component::{Dialog, Drawer, FormField, Listing, VerticalLayout};
use mateu::definitions::{Fetch, Fetched};
use mateu::prelude::*;
use mateu::rest::{DeclaredCall, RestCall, RestSource, RestUse};
use serde_json::{Value, json};
use std::sync::{Arc, Mutex};

#[model]
#[derive(Default, Clone)]
struct Country {
    code: String,
}

#[ui("/countries", rest_listing("countries", row_route = "countries/${row.code}"))]
#[derive(Default)]
struct Countries {}
impl List for Countries {
    type Row = Country;
    type Filters = NoFilters;
    async fn search(&self, _: Query<NoFilters>) -> Result<Found<Country>, ActionError> {
        Ok(vec![].into())
    }
}
#[actions]
impl Countries {
    #[list_toolbar_button]
    #[rest_action(url = "/close/${state.code}", proxy = true, for_each_selected_row = true)]
    fn close(&self) {}
    #[list_toolbar_button]
    #[eyes_only(roles = ["boss"])]
    #[rest_action(url = "/purge", proxy = true)]
    fn purge(&self) {}
}

#[model]
#[derive(Default)]
struct Address {
    city: String,
}
#[actions]
impl Address {
    #[button]
    #[rest_action(url = "/check", proxy = true)]
    fn check(&self) {}
}

#[ui("/profile", rest_data(url = "https://example.com/me", result_path = "profile"))]
#[derive(Default)]
struct Profile {
    #[field(rest_options("open", headers = [("X-Own", "1")]))]
    country: String,
    #[field(rest_options("countries", headers = [("X-Own", "Bearer ${secret.KEY}")]))]
    origin: String,
    #[field(rest_options("countries", url = "/own", headers = [("Authorization", "Bearer own")]))]
    other: String,
    locked: bool,
    address: Address,
}
#[actions]
impl Profile {
    #[button]
    #[rest_action(url = "https://example.com/hi", headers = [("X-A", "1")], success_message = "Sent")]
    fn send(&self) {}
    #[button]
    #[rest_action(url = "/own", proxy = true, headers = [("Authorization", "Bearer ${secret.KEY}")], body = "k=${secret.KEY}")]
    fn call(&self) {}
    #[button]
    #[eyes_only(roles = ["boss"])]
    #[rest_action(url = "/own", proxy = true)]
    fn boss(&self) {}
    #[button(enabled_when = "state.locked == false")]
    #[rest_action(url = "/own", proxy = true)]
    fn lock(&self) {}
}

fn written() -> RestCall {
    RestCall::post("/own").header("Authorization", "Bearer written-here").body("written-here").proxied()
}

#[ui("/tree")]
#[derive(Default)]
struct Tree {}
impl Page for Tree {
    fn component(&self) -> Option<Component> {
        Some(
            VerticalLayout::new(vec![
                FormField::new("z").options_source(written()).into(),
                FormField::new("y").options_source(RestCall::named("countries").header("X", "written-here")).into(),
                Listing::new("l").rows_source(written()).into(),
                FormField::new("open").options_source(RestCall::get("https://example.com/open").header("X-Open", "1")).into(),
            ])
            .into(),
        )
    }
    fn rest_calls(&self) -> Vec<DeclaredCall> {
        vec![DeclaredCall::new(RestUse::Options, "z", written())]
    }
}

type Calls = Arc<Mutex<Vec<Fetch>>>;

fn server(status: u16) -> (Calls, Mateu) {
    let calls = Calls::default();
    let kept = calls.clone();
    let countries = RestCall::get("http://up.test/countries").items_path("data").header("Authorization", "Bearer ${secret.KEY}").proxied();
    let mateu = Mateu::new()
        .page::<Countries>()
        .page::<Profile>()
        .page::<Tree>()
        .rest_source(RestSource::new("countries", countries))
        .rest_source(RestSource::new("open", RestCall::get("https://example.com/open")))
        .self_base_url("http://me.test")
        .secrets(|_| Some("s3cr3t".into()))
        .fetcher(move |fetch| {
            kept.lock().unwrap().push(fetch);
            async move { Ok(Fetched { status, body: r#"{"ok": true}"#.into() }) }
        })
        .log(|_| {})
        .build()
        .unwrap();
    (calls, mateu)
}

async fn ask(mateu: &Mateu, body: Value) -> Result<Value, String> {
    mateu.answer(&body, &RequestContext::default()).await.map_err(|refused| refused.to_string())
}

async fn fetch(mateu: &Mateu, page: &str, kind: &str, id: &str, state: Value) -> Result<Value, String> {
    let parameters = json!({"_sourceKind": kind, "_sourceId": id, "_forEachSelectedRow": true});
    let route = page.to_lowercase();
    ask(mateu, json!({"route": route, "serverSideType": page, "actionId": "__restfetch__", "parameters": parameters, "componentState": state})).await
}

fn made(calls: &Calls) -> Vec<(String, Option<String>)> {
    let auth = |f: &Fetch| f.headers.iter().find(|(name, _)| name == "Authorization").map(|(_, value)| value.clone());
    calls.lock().unwrap().drain(..).map(|f| (f.url.clone(), auth(&f))).collect()
}

fn has(text: &str, part: Value) -> bool {
    text.contains(&part.to_string())
}

#[tokio::test]
async fn the_browser_knows_the_calls_and_none_of_their_secrets() {
    let (_, mateu) = server(200);
    let list = ask(&mateu, json!({"route": "countries"})).await.unwrap();
    let text = list.to_string();
    assert!(text.contains(r#""rowsSource":{"ref":"countries"}"#) && text.contains(r#""rowRoute":"countries/${row.code}""#), "{text}");
    assert!(has(&text, json!({"id": "__restfetch__", "validationRequired": false})));
    assert!(!text.contains(r#""type":"OnLoad""#), "a first search would replace the rows of the source: {text}");
    assert_eq!(list["restSources"][0]["name"], "countries");
    let text = ask(&mateu, json!({"route": "profile"})).await.unwrap().to_string();
    assert!(text.contains(
        r#""id":"__restdata__","validationRequired":false,"restAction":{"source":{"url":"https://example.com/me","method":"GET"},"resultPath":"profile"}"#
    ));
    assert!(text.contains(r#"{"type":"OnLoad","actionId":"__restdata__"}"#));
    assert!(text.contains(r#""optionsSource":{"ref":"open","headers":{"X-Own":"1"}}"#), "{text}");
    assert!(text.contains(r#""successMessage":"Sent""#) && text.contains(r#""headers":{"X-A":"1"}"#));
    let tree = ask(&mateu, json!({"route": "tree"})).await.unwrap().to_string();
    assert!(tree.contains(r#""optionsSource":{"url":"/own","method":"POST","proxy":true}"#), "{tree}");
    assert!(tree.contains(r#""optionsSource":{"ref":"countries"}"#));
    assert!(tree.contains(r#""rowsSource":{"url":"/own","method":"POST","proxy":true}"#) && tree.contains(r#""headers":{"X-Open":"1"}"#));
    for text in [list.to_string(), text, tree] {
        assert!(!text.contains("secret.KEY") && !text.contains("written-here") && !text.contains("Bearer own"), "{text}");
    }
}

#[tokio::test]
async fn the_server_makes_the_calls_of_the_page_for_who_may_press() {
    let (calls, mateu) = server(200);
    let answer = fetch(&mateu, "Profile", "action", "call", json!({})).await.unwrap();
    assert_eq!(answer["appData"]["_restfetch"], json!({"ok": true}));
    let sent = calls.lock().unwrap()[0].clone();
    assert_eq!((sent.method.as_str(), sent.body.as_deref()), ("POST", Some("k=s3cr3t")));
    assert_eq!(made(&calls), [("http://me.test/own".into(), Some("Bearer s3cr3t".into()))]);
    // What the field says wins over the catalogue.
    fetch(&mateu, "Profile", "options", "other", json!({})).await.unwrap();
    fetch(&mateu, "Tree", "options", "z", json!({})).await.unwrap();
    fetch(&mateu, "Countries", "rows", "crud", json!({})).await.unwrap();
    fetch(&mateu, "Profile", "action", "nested-form-action-address-check", json!({})).await.unwrap();
    let (own, written) = (Some("Bearer own".to_string()), Some("Bearer written-here".to_string()));
    let (all, checked) = (("http://up.test/countries".into(), Some("Bearer s3cr3t".into())), ("http://me.test/check".into(), None));
    assert_eq!(made(&calls), [("http://me.test/own".into(), own), ("http://me.test/own".into(), written), all, checked]);
    let rows = json!({"crud_selected_items": [{"id": "1", "code": "es"}, {"id": "2", "code": "pt"}]});
    fetch(&mateu, "Countries", "action", "close", rows).await.unwrap();
    assert_eq!(made(&calls).into_iter().map(|(url, _)| url).collect::<Vec<_>>(), ["http://me.test/close/es", "http://me.test/close/pt"]);
}

#[tokio::test]
async fn a_call_that_is_not_for_the_caller_is_not_made() {
    let (calls, mateu) = server(200);
    for (page, id) in [("Profile", "boss"), ("Profile", "send"), ("Countries", "purge"), ("Countries", "other")] {
        assert!(fetch(&mateu, page, "action", id, json!({})).await.is_err(), "{page}.{id}");
    }
    let disabled = fetch(&mateu, "Profile", "action", "lock", json!({"locked": true})).await.unwrap();
    assert_eq!(disabled["messages"][0]["variant"], "error");
    let unknown = fetch(&mateu, "Profile", "action", "nothing", json!({})).await.unwrap();
    assert_eq!(unknown["appData"]["_restfetchError"]["status"], 404);
    assert!(made(&calls).is_empty());
}

#[tokio::test]
async fn a_button_that_calls_is_pressed_once_for_each_key() {
    for (status, times) in [(200, 1), (500, 2)] {
        let (calls, mateu) = server(status);
        let request = RequestContext { idempotency_key: Some("key-0001".into()), ..RequestContext::default() };
        let body =
            json!({"route": "profile", "serverSideType": "Profile", "actionId": "__restfetch__", "parameters": {"_sourceKind": "action", "_sourceId": "call"}});
        for _ in 0..2 {
            mateu.answer(&body, &request).await.unwrap();
        }
        assert_eq!(made(&calls).len(), times);
    }
}

#[ui("/misplaced", rest_listing("countries"))]
#[derive(Default)]
struct Misplaced {}
#[ui("/misplaced", rest_data("countries"))]
#[derive(Default)]
struct DataOfAList {}
impl List for DataOfAList {
    type Row = Country;
    type Filters = NoFilters;
    async fn search(&self, _: Query<NoFilters>) -> Result<Found<Country>, ActionError> {
        Ok(vec![].into())
    }
}
#[ui("/nowhere", rest_data(result_path = "x"))]
#[derive(Default)]
struct Nowhere {}

#[test]
fn a_call_nobody_would_make_stops_the_build() {
    let why = |built: Result<Mateu, mateu::BuildError>| built.unwrap_err().0;
    assert!(why(Mateu::new().page::<Misplaced>().build()).contains("rest_listing is of a List"));
    assert!(why(Mateu::new().page::<DataOfAList>().build()).contains("rest_data is of a form"));
    assert!(why(Mateu::new().page::<Nowhere>().build()).contains("needs a source or a url"));
    let twice = Mateu::new().rest_source(RestSource::new("a", RestCall::get("/a"))).rest_source(RestSource::new("a", RestCall::get("/b")));
    assert!(why(twice.build()).contains("declared twice"));
}

#[model]
#[derive(Default, Clone)]
struct Place {
    #[field(rest_options(url = "/towns/${state.region}", proxy = true))]
    town: String,
    #[field(eyes_only(roles = ["boss"]), rest_options(url = "/secret-towns", proxy = true))]
    hidden: String,
}
#[model]
#[derive(Default, Clone)]
struct Stay {
    id: String,
    #[field(read_only)]
    region: String,
    #[field(rest_options(url = "/rooms/${state.region}", proxy = true))]
    room: String,
    place: Place,
}
#[actions]
impl Place {
    #[button]
    #[rest_action(url = "/book/${state.region}", proxy = true)]
    fn book(&self) {}
    #[button]
    #[eyes_only(roles = ["boss"])]
    #[rest_action(url = "/free", proxy = true)]
    fn free(&self) {}
}
fn stay() -> Stay {
    Stay { id: "1".into(), region: "north".into(), ..Stay::default() }
}

#[ui("/stay")]
#[derive(Default)]
struct StayPage;
impl EditableView for StayPage {
    type Record = Stay;
    async fn load(&self, _: &RequestContext) -> Result<Stay, ActionError> {
        Ok(stay())
    }
    async fn save(&self, _: Stay, _: &RequestContext) -> Result<(), ActionError> {
        Ok(())
    }
}
#[ui("/stays")]
#[derive(Default)]
struct Stays;
impl Crud for Stays {
    type Row = Stay;
    async fn fetch(&self, _: &str) -> Result<Vec<Stay>, ActionError> {
        Ok(vec![stay()])
    }
    async fn get(&self, _: &str) -> Result<Option<Stay>, ActionError> {
        Ok(Some(stay()))
    }
    async fn save(&self, _: Stay) -> Result<(), ActionError> {
        Ok(())
    }
    async fn delete(&self, _: &str) -> Result<(), ActionError> {
        Ok(())
    }
}
#[ui("/form")]
#[derive(Default)]
struct StayForm {
    region: String,
    place: Place,
}

#[tokio::test]
async fn the_options_of_a_field_are_asked_for_wherever_it_is() {
    let calls = Calls::default();
    let kept = calls.clone();
    let mateu = Mateu::new()
        .page::<StayPage>()
        .page::<Stays>()
        .page::<StayForm>()
        .self_base_url("http://me.test")
        .fetcher(move |fetch| {
            kept.lock().unwrap().push(fetch);
            async { Ok(Fetched { status: 200, body: r#"[{"value": "1"}]"#.into() }) }
        })
        .log(|_| {})
        .build()
        .unwrap();
    let declared = |answer: &Value| has(&answer.to_string(), json!({"id": "__restfetch__", "validationRequired": false}));
    for (route, page, field, url) in [
        ("/stay/edit", "StayPage", "room", "rooms/north"),
        ("/stay/edit", "StayPage", "place-town", "towns/north"),
        ("/stays/1/edit", "Stays", "room", "rooms/north"),
        ("/stays/1/edit", "Stays", "place-town", "towns/north"),
        ("/form", "StayForm", "place-town", "towns/south"),
    ] {
        assert!(declared(&ask(&mateu, json!({"route": route})).await.unwrap()), "{route}");
        // What the record says and the caller may not change is what the call is made with.
        let state = json!({"region": "south", "id": "1"});
        let of = |field: &str| json!({"route": route, "serverSideType": page, "actionId": "__restfetch__", "componentState": state, "parameters": {"_sourceKind": "options", "_sourceId": field}});
        let answer = ask(&mateu, of(field)).await.unwrap();
        assert_eq!(answer["appData"]["_restfetch"][0]["value"], "1", "{route} {field}: {answer}");
        assert_eq!(made(&calls), [(format!("http://me.test/{url}"), None)], "{route} {field}");
        assert!(ask(&mateu, of("place-hidden")).await.is_err() && made(&calls).is_empty(), "{route}");
        let press = |button: &str| {
            let mut body = of("");
            body["parameters"] = json!({"_sourceKind": "action", "_sourceId": format!("nested-form-action-place-{button}")});
            body
        };
        let answer = ask(&mateu, press("book")).await.unwrap();
        let region = url.rsplit('/').next().unwrap();
        assert_eq!(made(&calls), [(format!("http://me.test/book/{region}"), None)], "{route}: {answer}");
        assert!(ask(&mateu, press("free")).await.is_err() && made(&calls).is_empty(), "{route}");
    }
}

#[test]
fn an_option_that_does_nothing_is_said_when_it_starts() {
    #[ui("/host")]
    #[derive(Default)]
    struct Host {
        #[field(subresource, participates_in_host_save)]
        stays: Stays,
    }
    let said = Arc::new(Mutex::new(vec![]));
    let kept = said.clone();
    Mateu::new().page::<Host>().log(move |line| kept.lock().unwrap().push(line.to_string())).build().unwrap();
    assert!(said.lock().unwrap().iter().any(|line| line.starts_with("Host.stays: participates_in_host_save")));
}

#[ui("/shown")]
#[derive(Default)]
struct Shown {}
#[actions]
impl Shown {
    #[button]
    fn dialog(&self) -> Component {
        Dialog::new("d", FormField::new("z").options_source(written())).into()
    }
    #[button]
    fn view(&self) -> Component {
        Drawer::new("d", Component::view(Tree::default())).into()
    }
    #[button]
    fn command(&self) -> UiCommand {
        UiCommand::dispatch_event("open", json!({"component": {"optionsSource": Value::from(written())}}))
    }
}

#[tokio::test]
async fn what_an_action_shows_has_no_secrets_either() {
    let mateu =
        Mateu::new().page::<Shown>().page::<Tree>().rest_source(RestSource::new("countries", RestCall::get("/c").proxied())).log(|_| {}).build().unwrap();
    for action in ["dialog", "view", "command"] {
        let answer = ask(&mateu, json!({"route": "shown", "serverSideType": "Shown", "actionId": action})).await.unwrap().to_string();
        assert!(answer.contains(r#""proxy":true"#) && !answer.contains("written-here"), "{action}: {answer}");
    }
}
