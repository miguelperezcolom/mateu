//! What an independent review of the first version found: values that were lost or changed, answers with no limit, and
//! mistakes nobody was told of.

use mateu::http::{Http, HttpOptions, Request};
use mateu::prelude::*;
use mateu::{Mateu, MateuBuilder, RequestContext};
use serde_json::{Value, json};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

async fn ask(mateu: &Mateu, body: Value) -> Value {
    mateu.answer(&body, &RequestContext::default()).await.unwrap_or_else(|e| json!({"refused": e.0}))
}
fn said(answer: &Value) -> &str {
    answer["messages"][0]["text"].as_str().unwrap_or_default()
}
fn state(answer: &Value) -> Value {
    answer["fragments"][0]["component"]["initialData"].clone()
}
fn quiet() -> MateuBuilder {
    Mateu::new().log(|_| {})
}

#[model]
#[derive(Default, Clone, Debug, PartialEq)]
pub struct Line {
    id: String,
    product: String,
    #[field(eyes_only(roles = ["hr"]))]
    cost: i64,
    #[field(hidden)]
    ledger: String,
    #[field(read_only)]
    total: i64,
}
#[model]
#[derive(Default, Clone, Debug, PartialEq)]
struct Part {
    product: String,
    quantity: u8,
    #[field(eyes_only(roles = ["hr"]))]
    cost: i64,
}
#[model]
#[derive(Default, Clone, Debug, PartialEq)]
struct Address {
    city: String,
    floor: u8,
}
#[model]
#[derive(Default, Clone, Debug, PartialEq)]
struct Invoice {
    #[field(editable_only_when_creating)]
    id: String,
    name: String,
    approved: i64,
    number: i64,
    numbers: Vec<i64>,
    tags: Vec<u8>,
    price: f32,
    address: Address,
    lines: Vec<Line>,
    parts: Vec<Part>,
}
impl Page for Invoice {
    fn is_read_only(&self, field: &str) -> bool {
        field == "approved"
    }
}

const BIG: i64 = 9_007_199_254_740_993;

fn invoice() -> Invoice {
    let line = |id: &str| Line { id: id.into(), product: "x".into(), cost: 40, ledger: format!("L-{id}"), total: 99 };
    Invoice {
        id: "1".into(),
        name: "A".into(),
        approved: 100,
        number: BIG,
        numbers: vec![1, BIG],
        tags: vec![1, 2],
        price: 19.99,
        address: Address { city: "Palma".into(), floor: 3 },
        lines: vec![line("1"), line("2")],
        parts: vec![Part { product: "p".into(), quantity: 1, cost: 7 }],
    }
}

// Each test has a thread of its own.
thread_local!(static STORED: Mutex<Invoice> = Mutex::new(invoice()));
fn stored() -> Invoice {
    STORED.with(|s| s.lock().unwrap().clone())
}
fn store(one: Invoice) {
    STORED.with(|s| *s.lock().unwrap() = one);
}

#[ui("/invoice")]
#[derive(Default)]
struct InvoicePage;
impl EditableView for InvoicePage {
    type Record = Invoice;
    async fn load(&self, _: &RequestContext) -> Result<Invoice, ActionError> {
        Ok(stored())
    }
    async fn save(&self, record: Invoice, _: &RequestContext) -> Result<(), ActionError> {
        store(record);
        Ok(())
    }
}
#[ui("/invoices")]
#[derive(Default)]
struct Invoices;
impl Crud for Invoices {
    type Row = Invoice;
    async fn fetch(&self, _: &str) -> Result<Vec<Invoice>, ActionError> {
        Ok(vec![stored()])
    }
    async fn get(&self, _: &str) -> Result<Option<Invoice>, ActionError> {
        Ok(Some(stored()))
    }
    async fn save(&self, record: Invoice) -> Result<(), ActionError> {
        store(record);
        Ok(())
    }
    async fn delete(&self, _: &str) -> Result<(), ActionError> {
        Ok(())
    }
}

/// What a browser makes of the numbers: all of them are f64.
fn through_a_browser(value: Value) -> Value {
    match value {
        Value::Number(n) if n.as_i64().is_some_and(|n| n.abs() > 1 << 53) => json!(n.as_f64().unwrap() as i64),
        Value::Array(items) => items.into_iter().map(through_a_browser).collect(),
        Value::Object(members) => members.into_iter().map(|(k, v)| (k, through_a_browser(v))).collect::<serde_json::Map<_, _>>().into(),
        other => other,
    }
}

/// Opens the form at a route, changes it and saves it.
async fn saved(route: &str, change: impl Fn(&mut Value)) -> String {
    let mateu = quiet().page::<InvoicePage>().page::<Invoices>().build().unwrap();
    let mut state = through_a_browser(state(&ask(&mateu, json!({"route": route})).await));
    change(&mut state);
    said(&ask(&mateu, json!({"route": route, "actionId": "save", "componentState": state})).await).to_string()
}

#[tokio::test]
async fn what_the_user_did_not_touch_stays_as_it_was() {
    for route in ["/invoice/edit", "/invoices/1/edit"] {
        store(invoice());
        let answer = saved(route, |s| s["name"] = "B".into()).await;
        assert!(answer.starts_with("Saved"), "{answer}");
        assert_eq!(stored(), Invoice { name: "B".into(), ..invoice() }, "{route}");
    }
}

#[tokio::test]
async fn what_cannot_be_read_is_an_error_of_its_field() {
    let cases = [
        ("tags", json!([1, 300, "x"]), "Tags: Not a valid value"),
        ("tags", json!("1,300,7"), "Tags: Not a valid value"),
        ("price", json!(1e300), "Price: Not a valid value"),
        ("address", json!({"city": "Inca", "floor": 300}), "Address: Floor: Not a valid value"),
        ("lines", json!(["1"]), "Lines: Not a valid value"),
        ("parts", json!([{"product": "p", "quantity": 300, "_rowNumber": 0}]), "Parts 1 · Quantity: Not a valid value"),
    ];
    for (field, value, wrong) in cases {
        for route in ["/invoice/edit", "/invoices/1/edit"] {
            store(invoice());
            let answer = saved(route, |s| s[field] = value.clone()).await;
            assert!(answer.contains(wrong) || answer.contains(&wrong.replace("Address: ", "")), "{field} at {route}: {answer}");
            assert_eq!(stored(), invoice(), "{field} at {route}");
        }
    }
    assert!(saved("/invoice/edit", |s| s["tags"] = json!("4,5")).await.starts_with("Saved"));
    assert_eq!(stored().tags, [4, 5]);
}

#[tokio::test]
async fn a_form_shows_the_number_that_was_written() {
    let mateu = quiet().page::<InvoicePage>().build().unwrap();
    assert_eq!(state(&ask(&mateu, json!({"route": "/invoice/edit"})).await)["price"], json!(19.99));
}

#[tokio::test]
async fn saving_many_rows_takes_as_long_as_reading_them() {
    const MANY: usize = 20_000;
    let started = Instant::now();
    let lines = (0..MANY).map(|i| Line { id: i.to_string(), cost: i as i64, ..Line::default() }).collect::<Vec<_>>();
    let parts = (0..MANY).map(|i| Part { product: format!("p{}", i / 2), quantity: 1, cost: i as i64 }).collect::<Vec<_>>();
    let many = Invoice { lines, parts, ..invoice() };
    store(many.clone());
    // Turned round, and with one more.
    let answer = saved("/invoices/1/edit", |s| {
        s["lines"].as_array_mut().unwrap().reverse();
        s["lines"].as_array_mut().unwrap().push(json!({"id": "new", "product": "n"}));
    })
    .await;
    assert_eq!(answer, "Saved");
    let now = stored();
    assert!(now.lines[..MANY].iter().rev().eq(&many.lines) && now.lines.len() == MANY + 1 && now.parts == many.parts);
    // As many that are of none, over a few.
    store(Invoice { lines: many.lines[..60].to_vec(), ..invoice() });
    assert_eq!(saved("/invoices/1/edit", |s| s["lines"] = (0..MANY).map(|_| json!({"id": "z"})).collect()).await, "Saved");
    // With a walk over the rows for each row it takes minutes.
    assert!(started.elapsed() < Duration::from_secs(20), "{:?}", started.elapsed());
}

#[model]
#[derive(Default)]
struct Branch {
    name: String,
    left: Option<Box<Branch>>,
    right: Option<Box<Branch>>,
}
#[ui("/note")]
#[derive(Default)]
struct Note {
    extra: Value,
    branch: Branch,
}
#[actions]
impl Note {
    #[action]
    fn again(&self) -> Effect {
        Effect::Refresh
    }
}

#[tokio::test]
async fn the_answer_does_not_double_with_each_level() {
    let mateu = quiet().page::<Note>().build().unwrap();
    let size =
        async |field: &str, value: Value| ask(&mateu, json!({"route": "/note", "actionId": "again", "componentState": {field: value}})).await.to_string().len();
    let (mut extra, mut branch) = (json!(1), json!({"name": "leaf"}));
    let empty = size("extra", json!(1)).await;
    for depth in 1..=100 {
        extra = json!({"a": extra});
        if depth % 10 == 0 {
            assert!(size("extra", extra.clone()).await < empty + 200 * depth, "{depth}");
        }
    }
    for _ in 0..16 {
        branch = json!({"name": "b", "left": branch});
    }
    assert!(size("branch", branch).await < 400_000);
}

async fn build_id(options: HttpOptions) -> String {
    let http = Http::new(quiet().page::<Note>().page::<InvoicePage>().http(options).build().unwrap());
    let headers = vec![("Content-Type".into(), "application/json".into())];
    let rq = Request {
        method: "POST".into(),
        path: "/mateu/v3/sync/note".into(),
        headers,
        body: br#"{"route":"/note"}"#.to_vec(),
        identity: None,
        ..Request::default()
    };
    http.answer(rq).await.headers.into_iter().find(|(name, _)| name == "X-Mateu-Build").unwrap().1
}

/// It runs again in processes of their own: the addresses of a program are others in each one.
#[tokio::test]
async fn the_build_is_the_same_in_every_instance() {
    let own = build_id(HttpOptions::default()).await;
    if std::env::var("MATEU_TEST_BUILD").is_ok() {
        return println!("build={own}.");
    }
    for _ in 0..3 {
        let out = tokio::process::Command::new(std::env::current_exe().unwrap())
            .args(["--exact", "the_build_is_the_same_in_every_instance", "--nocapture"])
            .env("MATEU_TEST_BUILD", "1")
            .output()
            .await
            .unwrap();
        assert!(String::from_utf8_lossy(&out.stdout).contains(&format!("build={own}.")));
    }
    assert_eq!(build_id(HttpOptions { build_id: Some("7".into()), ..HttpOptions::default() }).await, "7");
}

macro_rules! area {
    ($module:ident $list:ident $route:literal $record:ident) => {
        mod $module {
            use super::*;
            #[model]
            #[derive(Default)]
            pub struct Inner {
                detail_id: Option<String>,
            }
            impl List for Inner {
                type Row = Line;
                type Filters = NoFilters;
                async fn search(&self, _: Query<NoFilters>) -> Result<Found<Line>, ActionError> {
                    Ok(vec![Line { product: stringify!($module).into(), ..Line::default() }].into())
                }
            }
            #[model]
            #[derive(Default)]
            pub struct $record {
                id: String,
                name: String,
            }
            #[ui($route)]
            #[derive(Default)]
            pub struct $list {
                detail: $record,
            }
            #[allow(dead_code)]
            #[ui("/with")]
            #[derive(Default)]
            pub struct With {
                #[field(subresource)]
                inner: Inner,
            }
        }
    };
}
area!(rooms Hotels "/hotels" Detail);
area!(seats Buses "/buses" Detail);

mod other {
    use super::*;
    #[ui("/inner")]
    #[derive(Default)]
    pub struct Inner {
        name: String,
    }
    #[ui("/other")]
    #[derive(Default)]
    pub struct Host {
        #[field(subresource)]
        inner: crate::seats::Inner,
    }
}

#[tokio::test]
async fn two_types_that_a_request_could_not_tell_apart_stop_the_start() {
    // Two forms with one name are no problem: nobody asks for them by it.
    let mateu = quiet().page::<rooms::Hotels>().page::<seats::Buses>().build().unwrap();
    assert!(ask(&mateu, json!({"route": "/buses"})).await["refused"].is_null());
    let why = quiet().page::<rooms::With>().page::<other::Host>().build().unwrap_err().to_string();
    assert!(why.contains("rooms::Inner") && why.contains("seats::Inner"), "{why}");
    let why = quiet().page::<other::Inner>().page::<rooms::With>().build().unwrap_err().to_string();
    assert!(why.contains("rooms::Inner") && why.contains("other::Inner"), "{why}");
}

#[model]
#[derive(Default, Clone)]
struct User {
    id: String,
    #[field(pattern(r"^(?=.*\d).{8,}$"))]
    password: String,
}
#[ui("/user")]
#[derive(Default)]
struct UserPage;
impl EditableView for UserPage {
    type Record = User;
    async fn load(&self, _: &RequestContext) -> Result<User, ActionError> {
        Ok(User::default())
    }
    async fn save(&self, _: User, _: &RequestContext) -> Result<(), ActionError> {
        Ok(())
    }
}
#[ui("/users")]
#[derive(Default)]
struct Users;
impl List for Users {
    type Row = User;
    type Filters = NoFilters;
    async fn search(&self, _: Query<NoFilters>) -> Result<Found<User>, ActionError> {
        Ok(vec![].into())
    }
}
impl Navigable for Users {
    type Detail = User;
    async fn view(&self, _: &str) -> Result<Option<User>, ActionError> {
        Ok(None)
    }
}
#[ui("/team")]
#[derive(Default)]
struct Team {
    users: Vec<User>,
}

#[test]
fn a_pattern_the_server_cannot_read_stops_the_start_wherever_it_is() {
    for build in [quiet().page::<UserPage>().build(), quiet().page::<Users>().build(), quiet().page::<Team>().build()] {
        let why = build.unwrap_err().to_string();
        assert!(why.contains("User.password") && why.contains("look-around"), "{why}");
    }
}

#[model]
#[derive(Default)]
struct Supplier {
    #[field(lookup)]
    city: String,
    stops: Vec<Stop>,
}
#[model]
#[derive(Default)]
struct Stop {
    #[field(lookup)]
    place: String,
}
impl Page for Supplier {
    fn lookup(&self, field: &str, _: &str, _: usize, _: usize) -> LookupPage {
        LookupPage { total: if field == "city" { 7 } else { 9 }, ..LookupPage::default() }
    }
    fn lookup_label(&self, field: &str, value: &serde_json::Value) -> Option<String> {
        Some(format!("{field} {}", value.as_str()?))
    }
}
#[ui("/open")]
#[derive(Default)]
struct Open {
    supplier: Supplier,
    maybe: Option<Supplier>,
    #[field(eyes_only(roles = ["hr"]))]
    secret: Supplier,
}

#[tokio::test]
async fn a_lookup_of_a_form_inside_gets_its_options() {
    let mateu = quiet().page::<Open>().build().unwrap();
    assert!(ask(&mateu, json!({"route": "/open"})).await.to_string().contains("search-supplier-city"));
    for (field, total) in [("supplier-city", 7), ("supplier-stops-place", 9), ("maybe-city", 7)] {
        let answer = ask(&mateu, json!({"route": "/open", "actionId": format!("search-{field}")})).await;
        assert_eq!(answer["fragments"][0]["data"][field]["totalElements"], total, "{field}: {answer}");
    }
    for refused in ["secret-city", "supplier-nothing", "nothing-city"] {
        assert!(!ask(&mateu, json!({"route": "/open", "actionId": format!("search-{refused}")})).await["refused"].is_null(), "{refused}");
    }
}

#[ui("/labelled")]
struct Labelled {
    supplier: Supplier,
    #[field(eyes_only(roles = ["hr"]))]
    secret: Supplier,
    unnamed: Stop,
}
impl Default for Labelled {
    fn default() -> Self {
        let palma = || Supplier { city: "PMI".into(), stops: vec![] };
        Self { supplier: palma(), secret: palma(), unnamed: Stop { place: "7".into() } }
    }
}

#[tokio::test]
async fn a_lookup_of_a_form_inside_shows_its_label_on_load() {
    let mateu = quiet().page::<Labelled>().build().unwrap();
    let data = ask(&mateu, json!({"route": "/labelled"})).await["fragments"][0]["data"].clone();
    assert_eq!(data["supplier-city-label"], "city PMI", "{data}");
    assert_eq!(data["supplier-city"]["content"], json!([{"value": "PMI", "label": "city PMI"}]));
    assert!(data["secret-city-label"].is_null() && data["unnamed-place-label"].is_null(), "{data}");
}

#[model]
#[derive(Default, Clone, Debug)]
struct Country {
    code: String,
    name: String,
}
thread_local!(static COUNTRIES: Mutex<Vec<Country>> = Mutex::default());
#[ui("/countries")]
#[derive(Default)]
struct Countries;
impl Crud for Countries {
    type Row = Country;
    fn id_of(&self, one: &Country) -> Option<String> {
        Some(one.code.clone())
    }
    async fn fetch(&self, _: &str) -> Result<Vec<Country>, ActionError> {
        Ok(COUNTRIES.with(|c| c.lock().unwrap().clone()))
    }
    async fn get(&self, id: &str) -> Result<Option<Country>, ActionError> {
        Ok(COUNTRIES.with(|c| c.lock().unwrap().iter().find(|c| c.code == id).cloned()))
    }
    async fn save(&self, one: Country) -> Result<(), ActionError> {
        COUNTRIES.with(|c| c.lock().unwrap().push(one));
        Ok(())
    }
    async fn delete(&self, _: &str) -> Result<(), ActionError> {
        Ok(())
    }
}

#[tokio::test]
async fn a_record_is_not_written_over_another_one() {
    COUNTRIES.with(|c| c.lock().unwrap().extend(["ES", "FR"].map(|code| Country { code: code.into(), name: code.into() })));
    let mateu = quiet().page::<Countries>().build().unwrap();
    let rename = |code: &str| json!({"route": "/countries/ES/edit", "actionId": "save", "componentState": {"code": code, "name": "Spain"}});
    assert!(said(&ask(&mateu, rename("FR")).await).contains("already exists"));
    assert_eq!(said(&ask(&mateu, rename("ES")).await), "Saved");
    assert_eq!(said(&ask(&mateu, rename("XX")).await), "Saved");
}

mod named {
    use mateu::prelude::*;

    #[derive(Default, Choices, Clone, Copy)]
    pub enum Discount {
        #[default]
        None,
        Some,
        Ok,
    }
    #[allow(unused_imports)]
    use Discount::*;

    /// Names of the user's that the macros must not trip over.
    #[ui("/actions")]
    #[derive(Default)]
    pub struct Actions {
        discount: Discount,
        #[field(max = 10_000_000_000)]
        amount: i64,
        #[cfg(any())]
        missing: NoSuchType,
    }
}
use named::Actions;

#[actions]
impl Actions {
    #[button]
    fn boxed(&self) -> Result<Message, ActionError> {
        let failed: Result<Message, Box<dyn std::error::Error + Send + Sync>> = Err("boxed".into());
        failed.map_err(ActionError::new)
    }
    #[button]
    fn any(&self) -> Result<Message, ActionError> {
        use anyhow::Context;
        let failed: anyhow::Result<Message> = Err(UserError::new("Not today").into());
        failed.context("paying").map_err(ActionError::new)
    }
    #[cfg(any())]
    #[button]
    fn missing(&self) -> NoSuchType {}
}

#[tokio::test]
async fn what_an_action_fails_with_can_be_of_any_library() {
    let lines = Arc::new(Mutex::new(vec![]));
    let log = lines.clone();
    let mateu = Mateu::new().page::<Actions>().log(move |line| log.lock().unwrap().push(line.to_string())).build().unwrap();
    let run = |action: &str| ask(&mateu, json!({"route": "/actions", "actionId": action}));
    assert_eq!(said(&run("any").await), "Not today");
    assert!(!said(&run("boxed").await).contains("boxed"));
    assert!(lines.lock().unwrap().iter().any(|l| l.contains("boxed")));
    let over = json!({"route": "/actions", "actionId": "boxed", "componentState": {"amount": 10_000_000_001_i64}});
    assert!(said(&ask(&mateu, over).await).contains("at most 10000000000"));
    run("x\n[mateu] Refused: another").await;
    assert!(lines.lock().unwrap().iter().all(|l| !l.contains('\n')));
}

/// The example of the manual.
#[ui("/signup", title = "Sign up")]
#[derive(Default)]
struct SignUp {
    #[field(required, step = 1)]
    email: String,
    #[field(step = 2)]
    company: String,
    #[field(step = 3, read_only)]
    account: String,
}
impl Wizard for SignUp {}
#[actions]
impl SignUp {
    #[wizard_completion("Sign up")]
    fn sign_up(&mut self) {
        self.account = format!("{} of {}", self.email, self.company);
    }
}

#[tokio::test]
async fn the_wizard_of_the_manual_asks_for_everything_before_it_ends() {
    let mateu = quiet().page::<SignUp>().build().unwrap();
    let step = |action: &str, state: Value| ask(&mateu, json!({"route": "/signup", "actionId": action, "componentState": state}));
    let first = step("", json!({})).await;
    assert!(!first.to_string().contains(r#""actionId":"signUp""#), "{first}");
    let mut typed = state(&first);
    typed["email"] = "ada@example.com".into();
    let second = step("next", typed).await;
    let mut typed = state(&second);
    assert!(second.to_string().contains(r#""actionId":"signUp""#) && second.to_string().contains(r#""fieldId":"company""#), "{second}");
    typed["company"] = "Mirador".into();
    let last = step("signUp", typed).await;
    assert_eq!(state(&last)["account"], "ada@example.com of Mirador", "{last}");
}

#[cfg(feature = "chrono")]
mod dates {
    use super::*;
    use chrono::{NaiveDate, NaiveDateTime, NaiveTime};

    #[ui("/stay")]
    #[derive(Default)]
    struct Stay {
        #[field(required)]
        day: Option<NaiveDate>,
        at: Option<NaiveDateTime>,
        time: NaiveTime,
        nights: Vec<NaiveDate>,
    }
    #[actions]
    impl Stay {
        #[button]
        fn book(&self) -> String {
            format!("{:?} {:?} {:?} {:?}", self.day, self.at, self.time, self.nights)
        }
    }

    #[tokio::test]
    async fn the_dates_of_chrono_are_fields() {
        let mateu = quiet().page::<Stay>().build().unwrap();
        let drawn = ask(&mateu, json!({"route": "/stay"})).await.to_string();
        assert!(drawn.contains(r#""dataType":"date""#) && drawn.contains(r#""dataType":"dateTime""#) && drawn.contains(r#""dataType":"time""#), "{drawn}");
        let book = |state: Value| ask(&mateu, json!({"route": "/stay", "actionId": "book", "componentState": state}));
        let answer = book(json!({"day": "2026-05-11", "at": "2026-05-11T10:30", "time": "09:15:30", "nights": ["2026-05-11"]})).await;
        assert_eq!(said(&answer), "Some(2026-05-11) Some(2026-05-11T10:30:00) 09:15:30 [2026-05-11]");
        assert!(said(&book(json!({"day": "2026-02-31"})).await).contains("Day: Not a valid value"));
        assert!(said(&book(json!({"day": ""})).await).contains("Day: Cannot be empty"));
    }
}
