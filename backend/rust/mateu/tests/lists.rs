//! Lists: what they do inside the page that embeds them, and what they refuse before the store is asked.

use mateu::matrix::MatrixChanges;
use mateu::prelude::*;
use mateu::{Forbidden, Identity, Mateu, RequestContext, Route};
use serde_json::{Map, Value, json};
use std::cell::RefCell;

type Answer = Result<Value, Forbidden>;

#[model]
#[derive(Default, Clone)]
struct Guest {
    id: String,
    booking_id: Option<String>,
    #[field(required)]
    name: String,
    #[field(eyes_only(roles = ["hr"]))]
    salary: i64,
    #[field(read_only)]
    points: i64,
}

#[derive(Default)]
struct Store {
    guests: Vec<Guest>,
    calls: usize,
}

// Each test has a thread of its own.
thread_local!(static STORE: RefCell<Store> = RefCell::default());

fn guest(id: &str, booking: &str, name: &str) -> Guest {
    Guest { id: id.into(), booking_id: Some(booking.into()), name: name.into(), salary: 4321, points: 5 }
}

fn stocked() {
    let guests = vec![guest("g1", "7", "Ana"), guest("g2", "7", "Luis"), guest("g3", "8", "Not of this booking")];
    STORE.set(Store { guests, calls: 0 });
}

fn store<T>(ask: impl FnOnce(&mut Vec<Guest>) -> T) -> T {
    STORE.with_borrow_mut(|s| {
        s.calls += 1;
        ask(&mut s.guests)
    })
}

fn calls() -> usize {
    STORE.with_borrow(|s| s.calls)
}

fn kept(id: &str) -> Guest {
    STORE.with_borrow(|s| s.guests.iter().find(|g| g.id == id).cloned().expect("the guest is there"))
}

fn of_booking(booking: &Option<String>) -> Vec<Guest> {
    store(|all| all.iter().filter(|g| booking.is_none() || g.booking_id == *booking).cloned().collect())
}

fn put(mut guest: Guest) {
    store(|all| {
        if guest.id.is_empty() {
            guest.id = format!("g{}", all.len() + 1);
        }
        all.retain(|g| g.id != guest.id);
        all.push(guest);
        all.sort_by(|a, b| a.id.cmp(&b.id));
    });
}

macro_rules! guests_crud {
    ($(#[$look:meta])* $list:ident) => {
        $(#[$look])*
        #[derive(Default)]
        struct $list {
            booking_id: Option<String>,
        }
        impl Crud for $list {
            type Row = Guest;
            async fn fetch(&self, _: &str) -> Result<Vec<Guest>, ActionError> {
                Ok(of_booking(&self.booking_id))
            }
            async fn get(&self, id: &str) -> Result<Option<Guest>, ActionError> {
                Ok(store(|all| all.iter().find(|g| g.id == id).cloned()))
            }
            async fn save(&self, guest: Guest) -> Result<(), ActionError> {
                put(guest);
                Ok(())
            }
            async fn delete(&self, id: &str) -> Result<(), ActionError> {
                store(|all| all.retain(|g| g.id != id));
                Ok(())
            }
        }
    };
}
guests_crud!(
    #[ui("/lists-in-tabs/guests", title = "Guests")]
    Guests
);
guests_crud!(
    #[model(title = "Notes")]
    Notes
);
guests_crud!(
    #[model(title = "Kept notes")]
    KeptNotes
);
guests_crud!(
    #[ui("/payroll", title = "Payroll", eyes_only(roles = ["hr"]))]
    Payroll
);

#[actions]
impl Guests {
    #[list_toolbar_button]
    fn greet(&self, guests: Selected<Guest>) -> Message {
        Message::success(guests.0.iter().map(|g| format!("{} {}", g.name, g.points)).collect::<Vec<_>>().join(", "))
    }
    #[view_toolbar_button]
    fn promote(&self, guest: Opened<Guest>) -> Message {
        put(Guest { points: guest.points + 1, ..guest.clone() });
        Message::success(format!("{} promoted", guest.name))
    }
}

#[model(title = "Calls")]
#[derive(Default)]
struct Calls {
    booking_id: Option<String>,
}
impl List for Calls {
    type Row = Guest;
    type Filters = NoFilters;
    async fn search(&self, _: Query<NoFilters>) -> Result<Found<Guest>, ActionError> {
        Ok(of_booking(&self.booking_id).into())
    }
}
impl Navigable for Calls {
    type Detail = Guest;
    async fn view(&self, id: &str) -> Result<Option<Guest>, ActionError> {
        Ok(store(|all| all.iter().find(|g| g.id == id).cloned()))
    }
}
impl Editable for Calls {
    type Editor = Guest;
    async fn edit(&self, id: &str) -> Result<Option<Guest>, ActionError> {
        self.view(id).await
    }
    async fn save(&self, guest: Guest) -> Result<Option<String>, ActionError> {
        put(guest);
        Ok(None)
    }
}
impl Creatable for Calls {
    type Form = Guest;
    async fn creation_form(&self) -> Result<Guest, ActionError> {
        Ok(Guest::default())
    }
    async fn create(&self, guest: Guest) -> Result<(), ActionError> {
        put(guest);
        Ok(())
    }
}

#[model(title = "Booking")]
#[derive(Default)]
struct BookingPage {
    #[field(read_only)]
    booking_id: Option<String>,
    #[field(subresource)]
    guests: Guests,
    #[field(subresource)]
    notes: Notes,
    #[field(subresource)]
    calls: Calls,
}

/// The booking is chosen by the user: the lists are about it.
#[ui("/typed", title = "Typed")]
#[derive(Default)]
struct TypedPage {
    booking_id: Option<String>,
    #[field(subresource)]
    notes: Notes,
}

fn app() -> Mateu {
    stocked();
    let hr = mateu::meta::Gate { roles: vec!["hr".into()], ..Default::default() };
    Mateu::new()
        .page::<Guests>()
        .page::<Payroll>()
        .page::<TypedPage>()
        .route(Route::to::<BookingPage>("conformance/lists-in-tabs/bookings/:bookingId"))
        .route(Route::to::<KeptNotes>("closed/:bookingId").eyes_only(hr))
        .log(|_| {})
        .build()
        .expect("sound screens")
}

fn corpus(name: &str) -> Value {
    let path = format!("{}/../../../conformance/lists-in-tabs/{name}", env!("CARGO_MANIFEST_DIR"));
    serde_json::from_str(&std::fs::read_to_string(path).unwrap()).unwrap()
}

/// The first part of the answer that says `yes`, whatever is around it.
fn find<'v>(value: &'v Value, yes: &dyn Fn(&Value) -> bool) -> Option<&'v Value> {
    if yes(value) {
        return Some(value);
    }
    match value {
        Value::Array(all) => all.iter().find_map(|v| find(v, yes)),
        Value::Object(all) => all.values().find_map(|v| find(v, yes)),
        _ => None,
    }
}

/// A tab with a list, as the browser has it: it sends back the state it was given.
struct Tab {
    mateu: Mateu,
    list: &'static str,
    route: String,
    state: Map<String, Value>,
    last: Value,
}

impl Tab {
    async fn open(mateu: Mateu, list: &'static str) -> Self {
        let body = json!({"route": corpus("journey.json")["page"], "consumedRoute": "_empty"});
        let page = mateu.answer(&body, &RequestContext::default()).await.unwrap();
        let island = find(&page, &|n| n["type"] == "ServerSide" && n["serverSideType"] == list).expect("the list is in the page");
        let (route, state) = (island["route"].as_str().unwrap().to_string(), island["initialData"].as_object().unwrap().clone());
        let mut tab = Self { mateu, list, route, state, last: Value::Null };
        tab.act("", None).await.unwrap();
        tab
    }

    async fn send(&self, route: &str, action: &str, row: Option<&str>, state: &Map<String, Value>) -> Answer {
        let parameters = row.map_or(json!({}), |id| json!({"id": id}));
        let base = route.split('?').next();
        let body =
            json!({"route": route, "consumedRoute": base, "serverSideType": self.list, "actionId": action, "componentState": state, "parameters": parameters});
        self.mateu.answer(&body, &RequestContext::default()).await
    }

    async fn act(&mut self, action: &str, row: Option<&str>) -> Result<(), Forbidden> {
        let answer = self.send(&self.route, action, row, &self.state).await?;
        self.take(answer);
        if self.shows() == "list" && self.last["fragments"][0]["component"].is_object() {
            let rows = self.send(&self.route, "search", None, &self.state).await?;
            self.last["rows"] = names(&rows);
        }
        Ok(())
    }

    fn take(&mut self, answer: Value) {
        for command in answer["commands"].as_array().unwrap() {
            assert!(!["NavigateTo", "PushStateToHistory", "SetWindowTitle"].contains(&command["type"].as_str().unwrap()), "{command}");
        }
        for fragment in answer["fragments"].as_array().unwrap() {
            for more in [&fragment["component"]["initialData"], &fragment["state"]] {
                self.state.extend(more.as_object().cloned().unwrap_or_default());
            }
        }
        self.last = answer;
    }

    fn has(&self, action: &str) -> bool {
        find(&self.last["fragments"], &|n| n["actionId"] == action).is_some()
    }

    fn shows(&self) -> &str {
        match () {
            _ if self.has("cancel-new") => "new",
            _ if self.has("cancel-view") => "view",
            _ if self.has("cancel-edit") => "edit",
            _ => "list",
        }
    }
}

fn names(found: &Value) -> Value {
    let rows = found["fragments"][0]["data"]["crud"]["page"]["content"].as_array().unwrap();
    rows.iter().map(|r| r["name"].clone()).collect()
}

const LISTS: [&str; 3] = ["Guests", "Notes", "Calls"];

#[tokio::test]
async fn a_list_moves_inside_its_tab() {
    for list in LISTS {
        let mut tab = Tab::open(app(), list).await;
        for step in corpus("journey.json")["steps"].as_array().unwrap() {
            let action = step["action"].as_str().unwrap();
            for (name, value) in step["type"].as_object().into_iter().flatten() {
                tab.state.insert(name.clone(), value.clone());
            }
            match action {
                // The history of the browser: the tab is loaded again, as the page left it.
                "browser-back" => tab = Tab { state: Tab::open(tab.mateu.clone(), list).await.state, ..Tab::open(tab.mateu.clone(), list).await },
                "back" if tab.shows() == "list" => tab.act("", None).await.unwrap(),
                "back" => {
                    if tab.shows() == "edit" {
                        tab.act("cancel-edit", None).await.unwrap();
                    }
                    tab.act("cancel-view", None).await.unwrap();
                }
                action => tab.act(action, step["row"].as_str()).await.unwrap(),
            }
            let at = format!("{list}, {step}: {}", Value::from(tab.state.clone()));
            if let Some(shows) = step["shows"].as_str() {
                assert_eq!(tab.shows(), shows, "{at}");
            }
            if step["rows"].is_array() {
                assert_eq!(tab.last["rows"], step["rows"], "{at}");
            }
            if step["name"].is_string() {
                assert_eq!(tab.state["name"], step["name"], "{at}");
            }
            if let Some(saved) = step["saved"].as_object() {
                let there = STORE.with_borrow(|s| s.guests.iter().any(|g| g.name == saved["name"] && g.booking_id.as_deref() == saved["bookingId"].as_str()));
                assert!(there, "{at}");
            }
        }
    }
}

#[tokio::test]
async fn what_a_page_says_of_its_list_cannot_be_forged() {
    for list in LISTS {
        for case in corpus("forged-scope.json")["cases"].as_array().unwrap() {
            let mut tab = Tab::open(app(), list).await;
            if let Some(after) = case["after"].as_str() {
                tab.act(after, None).await.unwrap();
            }
            tab.state.extend(case["state"].as_object().cloned().unwrap_or_default());
            let seal = tab.state["_seal"].as_str().unwrap().to_string();
            let other = Tab::open(tab.mateu.clone(), if list == "Notes" { "Calls" } else { "Notes" }).await.state["_seal"].clone();
            let forged = match case["seal"].as_str() {
                Some("tampered") => Some(json!(format!("x{seal}"))),
                Some("another list") => Some(other),
                Some("stripped") => None,
                _ => Some(json!(seal)),
            };
            let route = tab.route.replace(&seal, forged.as_ref().and_then(Value::as_str).unwrap_or_default());
            match forged {
                Some(forged) => drop(tab.state.insert("_seal".into(), forged)),
                None => drop(tab.state.remove("_seal")),
            }
            let before = calls();
            let answer = tab.send(&route, case["action"].as_str().unwrap(), case["row"].as_str(), &tab.state).await;
            let at = format!("{list}, {}", case["name"]);
            if case["refused"] == true {
                assert!(answer.is_err(), "{at}");
                assert_eq!(calls(), before, "{at}: the store was asked");
                continue;
            }
            let answer = answer.unwrap();
            if case["rows"].is_array() {
                assert_eq!(names(&answer), case["rows"], "{at}");
            }
            if let Some(saved) = case["saved"].as_object() {
                assert_eq!(kept("g4").booking_id.as_deref(), saved["bookingId"].as_str(), "{at}");
            }
        }
    }
}

async fn ask(mateu: &Mateu, who: Option<Identity>, body: Value) -> Answer {
    mateu.answer(&body, &RequestContext { identity: who, ..RequestContext::default() }).await
}

async fn say(mateu: &Mateu, body: Value) -> Value {
    ask(mateu, None, body).await.expect("not refused")
}

#[tokio::test]
async fn the_seal_is_of_who_was_given_it_and_a_list_with_no_address_needs_it() {
    let tab = Tab::open(app(), "Notes").await;
    let body = json!({"route": tab.route, "actionId": "search", "componentState": tab.state});
    assert!(ask(&tab.mateu, Some(Identity::named("eve")), body).await.is_err());
    assert!(ask(&tab.mateu, None, json!({"serverSideType": "Notes", "actionId": "search"})).await.is_err());
    assert!(ask(&tab.mateu, None, json!({"route": "/_subresource/BookingPage/nothing", "actionId": "search"})).await.is_err());
    // Its own page is about no booking, whatever the state says.
    let own = json!({"route": "/lists-in-tabs/guests", "actionId": "search", "componentState": {"_pageScope": {"bookingId": "7"}}});
    assert_eq!(names(&say(&tab.mateu, own).await).as_array().unwrap().len(), 3);
}

#[tokio::test]
async fn a_list_is_about_what_the_user_chose() {
    let mateu = app();
    // The field is theirs to change, as in page-parent.json: `typed`.
    let page = say(&mateu, json!({"route": "/typed", "componentState": {"bookingId": "8"}})).await;
    let island = find(&page, &|n| n["serverSideType"] == "Notes").unwrap();
    let state = |booking: &str| {
        let mut state = island["initialData"].clone();
        state["bookingId"] = booking.into();
        state
    };
    let honest = say(&mateu, json!({"route": island["route"], "actionId": "search", "componentState": state("8")})).await;
    let forged = say(&mateu, json!({"route": island["route"], "actionId": "search", "componentState": state("7")})).await;
    assert_eq!(names(&honest), names(&forged));
}

#[tokio::test]
async fn a_closed_list_is_refused_before_its_store_is_asked() {
    let mateu = app();
    for route in ["/payroll", "/payroll/g1", "/payroll/g1/edit", "/payroll/new", "/closed/7", "/closed/7/g1"] {
        for action in ["", "search", "view", "edit", "save", "create", "delete", "history", "action-on-row-greet"] {
            assert!(ask(&mateu, None, json!({"route": route, "actionId": action})).await.is_err(), "{route} {action}");
        }
    }
    assert!(ask(&mateu, None, json!({"serverSideType": "Payroll", "actionId": "search"})).await.is_err());
    assert_eq!(calls(), 0);
    let hr = Identity::named("ana").roles(["hr"]);
    assert_eq!(names(&ask(&mateu, Some(hr), json!({"route": "/payroll", "actionId": "search"})).await.unwrap()).as_array().unwrap().len(), 3);
}

#[tokio::test]
async fn a_field_the_caller_may_not_read_is_in_no_answer_and_stays_as_it_was() {
    let mateu = app();
    for (route, action) in [("", ""), ("", "search"), ("/g1", ""), ("/g1/edit", "")] {
        let answer = say(&mateu, json!({"route": format!("/lists-in-tabs/guests{route}"), "actionId": action})).await.to_string();
        assert!(!answer.contains("salary") && !answer.contains("4321"), "{route} {action}: {answer}");
    }
    let state = json!({"name": "Ana B", "salary": 1, "points": 99, "id": "g2"});
    say(&mateu, json!({"route": "/lists-in-tabs/guests/g1/edit", "actionId": "save", "componentState": state})).await;
    let saved = kept("g1");
    assert_eq!((saved.name.as_str(), saved.salary, saved.points), ("Ana B", 4321, 5));
    // Nor can it be ordered or filtered by: that says what is in it.
    let sorted = json!({"route": "/lists-in-tabs/guests", "actionId": "search", "componentState": {"salary": "4321", "sort": [{"fieldId": "salary", "direction": "descending"}]}});
    assert_eq!(names(&say(&mateu, sorted).await), json!(["Ana B", "Luis", "Not of this booking"]));
}

#[tokio::test]
async fn the_buttons_of_a_list_get_the_records_of_the_store() {
    let mateu = app();
    let forged = json!({"crud_selected_items": [{"id": "g1", "name": "Root", "points": 1000}, {"id": "g1"}, {"id": "nobody"}]});
    let greeted = say(&mateu, json!({"route": "/lists-in-tabs/guests", "actionId": "action-on-row-greet", "componentState": forged})).await;
    assert_eq!(greeted["messages"][0]["text"], "Ana 5");
    let promoted = say(&mateu, json!({"route": "/lists-in-tabs/guests/g2", "actionId": "action-on-view-promote", "componentState": {"points": 50}})).await;
    assert_eq!((promoted["messages"][0]["text"].as_str(), kept("g2").points), (Some("Luis promoted"), 6));
    let gone = say(&mateu, json!({"route": "/lists-in-tabs/guests/gone", "actionId": "action-on-view-promote"})).await;
    assert_eq!(gone["messages"][0]["variant"], "error");
    for no_such in ["promote", "action-on-row-promote", "action-on-view-greet", "action-on-row-"] {
        assert!(ask(&mateu, None, json!({"route": "/lists-in-tabs/guests", "actionId": no_such})).await.is_err(), "{no_such}");
    }
}

#[tokio::test]
async fn odd_requests_get_an_answer() {
    let mateu = app();
    let odd = [json!(null), json!(7), json!("x"), json!([1]), json!({"a": {}}), json!(-1), json!(1e300)];
    let actions = ["", "search", "delete", "view", "save", "create", "action-on-row-greet", "nested-form-action-x", "supplier_add", "search-name", "history"];
    for value in &odd {
        for action in actions {
            for route in ["", "/g1", "/g1/edit", "/new", "/%zz", "/g1/edit/more"] {
                let state = json!({"page": value, "size": value, "sort": value, "crud_selected_items": value, "searchText": value, "name": value, "id": value});
                let body = json!({"route": format!("/lists-in-tabs/guests{route}"), "actionId": action, "componentState": state, "parameters": {"id": value}});
                if let Ok(answer) = ask(&mateu, None, body).await {
                    assert_ne!(answer["messages"][0]["title"], "Something went wrong", "{action} {route} {value}");
                }
            }
        }
    }
}

#[tokio::test]
async fn a_record_that_is_there_is_not_created_again() {
    let mateu = app();
    let create = |state: Value| json!({"route": "/lists-in-tabs/guests/new", "actionId": "create", "componentState": state});
    assert_eq!(say(&mateu, create(json!({"name": ""}))).await["messages"][0]["text"], "Please fill: Name");
    say(&mateu, create(json!({"name": "Eve", "id": "g1"}))).await;
    assert_eq!(kept("g1").name, "Ana");
    let missing = say(&mateu, json!({"route": "/lists-in-tabs/guests/gone/edit", "actionId": "save", "componentState": {"name": "Eve"}})).await;
    assert_eq!(missing["messages"][0]["variant"], "error");
    let page = say(&mateu, json!({"route": "/lists-in-tabs/guests/gone"})).await;
    assert_eq!(page["fragments"][0]["component"]["metadata"]["type"], "NotFound");
}

impl Audited for Guests {
    async fn history(&self, query: Query<AuditFilters>) -> Result<Found<AuditEntry>, ActionError> {
        let of = |field: &str| AuditEntry { field: Some(field.into()), new_value: Some("4321".into()), ..AuditEntry::default() };
        let all = ["name", "salary", "Salary", "guests[0].salary", "points"].map(of).to_vec();
        let total = all.len();
        Ok(Found::page(all.into_iter().skip(query.page * query.size).take(query.size).collect(), total))
    }
}

#[tokio::test]
async fn the_history_says_nothing_of_a_field_the_caller_may_not_read() {
    let mateu = app();
    let dialog = say(&mateu, json!({"route": "/lists-in-tabs/guests", "actionId": "history"})).await;
    let content = &dialog["fragments"][0]["component"]["metadata"]["content"];
    assert_eq!(content["serverSideType"], "Guests");
    let body = json!({"route": "/lists-in-tabs/guests", "serverSideType": "Guests", "actionId": "search", "componentState": content["initialData"]});
    let fields = |found: Value| {
        let page = found["fragments"][0]["data"]["crud"]["page"].clone();
        (page["content"].as_array().unwrap().iter().map(|r| r["field"].as_str().unwrap().to_string()).collect::<Vec<_>>(), page["totalElements"].clone())
    };
    assert_eq!(fields(say(&mateu, body.clone()).await), (vec!["name".into(), "points".into()], json!(2)));
    let hr = Identity::named("ana").roles(["hr"]);
    assert_eq!(fields(ask(&mateu, Some(hr), body).await.unwrap()).1, 5);
}

#[ui("/hotels/:id", title = "Hotel")]
#[derive(Default)]
struct Hotel {
    id: String,
}
#[actions]
impl Hotel {
    #[button]
    fn close(&self, matrix: MatrixChanges) -> Message {
        Message::new(format!("{} {}", self.id, matrix.selected_days("days").join(" ")))
    }
}

#[tokio::test]
async fn the_parameters_of_a_route_are_in_the_answer_and_are_not_the_browsers() {
    let mateu = Mateu::new().page::<Hotel>().build().unwrap();
    let page = say(&mateu, json!({"route": "/hotels/a%20b", "componentState": {"id": "other"}})).await;
    assert_eq!(page["fragments"][0]["data"]["_routeParams"], json!({"id": "a b"}));
    assert_eq!(page["fragments"][0]["state"]["id"], "a b");
    let days = json!([{"rowId": "2026-02", "columnIds": ["d28", "d29", "x", 3, null]}, {"rowId": "nothing", "columnIds": ["d1"]}, 7]);
    let body = json!({"route": "/hotels/7", "actionId": "close", "componentState": {"id": "8"}, "parameters": {"_selection": days}});
    assert_eq!(say(&mateu, body).await["messages"][0]["text"], "7 2026-02-28");
}

#[tokio::test]
async fn wrong_routes_do_not_start() {
    let twice = Mateu::new().route(Route::to::<Hotel>("a")).route(Route::to::<Hotel>("/a/")).build();
    assert!(twice.unwrap_err().0.contains("two routes /a"));
    let orphan = Mateu::new().route(Route::to::<Hotel>("a/b").under("a")).build();
    assert!(orphan.unwrap_err().0.contains("no route is /a"));
}

guests_crud!(
    #[ui("/desk", title = "Desk", edit_in_drawer)]
    Desk
);
guests_crud!(
    #[ui("/shut-desk", edit_in_drawer)]
    ShutDesk
);

/// The same list as in `BookingPage`: here it is the page that wants its drawer.
#[ui("/stay")]
#[derive(Default)]
struct Stay {
    #[field(subresource(context = ["bookingId=bookingId"]), edit_in_drawer)]
    notes: Notes,
    #[field(read_only)]
    booking_id: Option<String>,
}

fn desk() -> Mateu {
    stocked();
    let closed = mateu::meta::Gate { roles: vec!["hr".into()], ..Default::default() };
    let app = Mateu::new().page::<Desk>().page::<ShutDesk>().page::<Stay>().route(Route::to::<Stay>("stays/:bookingId"));
    app.route(Route::to::<Hotel>("shut-desk/:id").eyes_only(closed)).log(|_| {}).build().unwrap()
}

fn drawer(answer: &Value) -> &Value {
    let fragment = &answer["fragments"][0];
    assert_eq!((&fragment["action"], &fragment["component"]["metadata"]["type"]), (&json!("Add"), &json!("Drawer")), "{answer}");
    assert_eq!(fragment["component"]["id"], "crud-edit-drawer");
    &fragment["component"]["metadata"]
}

fn commands(answer: &Value) -> Vec<&str> {
    answer["commands"].as_array().unwrap().iter().map(|c| c["type"].as_str().unwrap()).collect()
}

/// What the form of a drawer sends: the state it was given, and what the user wrote.
fn from_drawer(route: &str, action: &str, drawer: &Value, typed: Value) -> Value {
    let mut state = drawer["content"]["initialData"].clone();
    state.as_object_mut().unwrap().extend(typed.as_object().unwrap().clone());
    json!({"route": route, "serverSideType": drawer["content"]["serverSideType"], "actionId": action, "componentState": state})
}

#[tokio::test]
async fn a_record_is_changed_in_a_drawer_over_its_list() {
    let mateu = desk();
    let list = say(&mateu, json!({"route": "/desk"})).await;
    let hears = |n: &Value| n["eventName"] == "mateu-crud:saved-in-drawer" && n["actionId"] == "search" && n["type"] == "OnCustomEvent";
    assert!(find(&list, &hears).is_some());

    let opened = say(&mateu, json!({"route": "/desk", "actionId": "view", "parameters": {"id": "g1"}})).await;
    let edit = drawer(&opened);
    assert!(commands(&opened).is_empty());
    assert_eq!((&edit["headerTitle"], &edit["content"]["initialData"]["name"]), (&json!("Edit"), &json!("Ana")));
    assert!(!opened.to_string().contains("4321"), "a field the caller may not read");

    // The id of the form is not the record it is of, and what is shut stays as it was.
    let saved = say(&mateu, from_drawer("/desk", "save", edit, json!({"name": "Ana B", "points": 99, "id": "g2"}))).await;
    assert_eq!(commands(&saved), ["MarkAsClean", "CloseModal"]);
    assert_eq!(saved["commands"][1]["data"]["eventName"], "mateu-crud:saved-in-drawer");
    assert_eq!((saved["messages"][0]["text"].as_str(), saved["fragments"].as_array().map(Vec::len)), (Some("Saved"), Some(0)));
    let (g1, g2) = (kept("g1"), kept("g2"));
    assert_eq!((g1.name.as_str(), g1.salary, g1.points, g2.name.as_str()), ("Ana B", 4321, 5, "Luis"));

    let cancelled = say(&mateu, from_drawer("/desk", "cancel-edit", edit, json!({}))).await;
    assert_eq!(commands(&cancelled), ["CloseModal", "MarkAsClean"]);

    let opened = say(&mateu, json!({"route": "/desk", "actionId": "new"})).await;
    assert_eq!(drawer(&opened)["headerTitle"], "New");
    let created = say(&mateu, from_drawer("/desk", "create", drawer(&opened), json!({"name": "Eva"}))).await;
    assert_eq!((commands(&created), kept("g4").name.as_str()), (vec!["MarkAsClean", "CloseModal"], "Eva"));

    let gone = json!({"route": "/desk", "actionId": "delete", "componentState": {"crud_selected_items": [{"id": "g4"}]}});
    assert_eq!(names(&say(&mateu, gone).await).as_array().unwrap().len(), 3);
    // Its addresses are pages, as they were.
    let page = say(&mateu, json!({"route": "/desk/g1/edit"})).await;
    assert_eq!(page["fragments"][0]["action"], "Replace");
}

#[tokio::test]
async fn what_goes_wrong_in_a_drawer_is_said_in_it() {
    let mateu = desk();
    let opened = say(&mateu, json!({"route": "/desk", "actionId": "view", "parameters": {"id": "g1"}})).await;
    let failed = say(&mateu, from_drawer("/desk", "save", drawer(&opened), json!({"name": "", "bookingId": "typed"}))).await;
    let again = drawer(&failed);
    let said = find(again, &|n| n["id"] == "crud-drawer-error").expect("the notice");
    assert_eq!((&said["metadata"]["text"], &said["metadata"]["theme"]), (&json!("Please fill: Name"), &json!("danger")));
    assert_eq!(again["content"]["initialData"]["bookingId"], "typed");
    assert!(!commands(&failed).contains(&"CloseModal"));
    assert_eq!(kept("g1").name, "Ana");
    // It can still be saved, and it is still the same record.
    say(&mateu, from_drawer("/desk", "save", again, json!({"name": "Ana C"}))).await;
    assert_eq!((kept("g1").name.as_str(), STORE.with_borrow(|s| s.guests.len())), ("Ana C", 3));

    // A change that names no record, or one that is gone, is not a new record.
    for state in [json!({"name": "Nobody"}), json!({"name": "Nobody", "_inDrawer": true, "_recordId": "gone"})] {
        let answer = say(&mateu, json!({"route": "/desk", "actionId": "save", "componentState": state})).await;
        assert_eq!(answer["messages"][0]["variant"], "error", "{state}");
    }
    let gone = say(&mateu, json!({"route": "/desk", "actionId": "view", "parameters": {"id": "gone"}})).await;
    assert_eq!((gone["messages"][0]["variant"].as_str(), gone["fragments"].as_array().map(Vec::len)), (Some("error"), Some(0)));
    assert_eq!(STORE.with_borrow(|s| s.guests.len()), 3);
}

#[tokio::test]
async fn a_drawer_opens_only_what_its_address_opens() {
    let mateu = desk();
    let list = say(&mateu, json!({"route": "/shut-desk", "actionId": "search"})).await;
    assert_eq!(names(&list).as_array().unwrap().len(), 3, "the list itself is open");
    let before = calls();
    let state = json!({"_inDrawer": true, "_recordId": "g1", "name": "Eve"});
    for (action, id) in [("view", "g1"), ("edit", "g1"), ("save", "g1")] {
        let body = json!({"route": "/shut-desk", "actionId": action, "componentState": state, "parameters": {"id": id}});
        assert!(ask(&mateu, None, body).await.is_err(), "{action}");
    }
    assert_eq!(calls(), before);
    assert_eq!(kept("g1").name, "Ana");
}

#[tokio::test]
async fn a_page_can_want_a_drawer_for_the_list_it_embeds() {
    let mateu = desk();
    let page = say(&mateu, json!({"route": "/stays/7"})).await;
    let island = find(&page, &|n| n["type"] == "ServerSide" && n["serverSideType"] == "Notes").unwrap();
    let route = island["route"].as_str().unwrap();
    let body = |action: &str| json!({"route": route, "actionId": action, "componentState": island["initialData"], "parameters": {"id": "g1"}});
    let edit = say(&mateu, body("view")).await;
    say(&mateu, from_drawer(route, "save", drawer(&edit), json!({"name": "Ana B", "bookingId": "8"}))).await;
    assert_eq!((kept("g1").name.as_str(), kept("g1").booking_id.as_deref()), ("Ana B", Some("7")));
    let new = say(&mateu, body("new")).await;
    say(&mateu, from_drawer(route, "create", drawer(&new), json!({"name": "Eva", "bookingId": "8"}))).await;
    assert_eq!(kept("g4").booking_id.as_deref(), Some("7"));
    // Without the seal of its page there is no list.
    let mut forged = from_drawer(route.split('?').next().unwrap(), "save", drawer(&edit), json!({}));
    forged["componentState"].as_object_mut().unwrap().remove("_seal");
    assert!(ask(&mateu, None, forged).await.is_err());
}

#[test]
fn a_drawer_is_of_a_list() {
    #[ui("/no-list", edit_in_drawer)]
    #[derive(Default)]
    struct NoList {}
    #[ui("/no-list-in-it")]
    #[derive(Default)]
    struct NoListInIt {
        #[field(edit_in_drawer)]
        name: String,
    }
    for app in [Mateu::new().page::<NoList>(), Mateu::new().page::<NoListInIt>()] {
        assert!(app.build().unwrap_err().0.contains("edit_in_drawer is of a list"));
    }
}

/// Its records are changed, and there is no page to see them.
#[ui("/calls", title = "Calls to make")]
#[derive(Default)]
struct CallsToMake;
impl List for CallsToMake {
    type Row = Guest;
    type Filters = NoFilters;
    async fn search(&self, _: Query<NoFilters>) -> Result<Found<Guest>, ActionError> {
        Ok(of_booking(&None).into())
    }
}
impl Editable for CallsToMake {
    type Editor = Guest;
    async fn edit(&self, id: &str) -> Result<Option<Guest>, ActionError> {
        Ok(store(|all| all.iter().find(|g| g.id == id).cloned()))
    }
    async fn save(&self, guest: Guest) -> Result<Option<String>, ActionError> {
        put(guest);
        Ok(None)
    }
}

#[tokio::test]
async fn records_with_no_page_to_see_them_are_changed_in_a_drawer() {
    stocked();
    let mateu = Mateu::new().page::<CallsToMake>().log(|_| {}).build().unwrap();
    let list = say(&mateu, json!({"route": "/calls"})).await;
    assert!(find(&list, &|n| n["eventName"] == "mateu-crud:saved-in-drawer").is_some());
    let opened = say(&mateu, json!({"route": "/calls", "actionId": "view", "parameters": {"id": "g1"}})).await;
    let saved = say(&mateu, from_drawer("/calls", "save", drawer(&opened), json!({"name": "Ana B"}))).await;
    assert_eq!((commands(&saved), kept("g1").name.as_str()), (vec!["MarkAsClean", "CloseModal"], "Ana B"));
    // Its address is a page, as it was.
    let page = say(&mateu, json!({"route": "/calls/g1/edit"})).await;
    assert_eq!(page["fragments"][0]["action"], "Replace");
}

#[model]
#[derive(Default, Clone)]
struct Rate {
    id: String,
    #[field(required)]
    name: String,
    #[field(version)]
    version: i64,
}

thread_local!(static RATE: RefCell<Rate> = RefCell::default());

#[ui("/rates", title = "Rates", edit_in_drawer)]
#[derive(Default)]
struct Rates;
impl Crud for Rates {
    type Row = Rate;
    async fn fetch(&self, _: &str) -> Result<Vec<Rate>, ActionError> {
        Ok(vec![RATE.with_borrow(Clone::clone)])
    }
    async fn get(&self, _: &str) -> Result<Option<Rate>, ActionError> {
        Ok(Some(RATE.with_borrow(Clone::clone)))
    }
    async fn save(&self, rate: Rate) -> Result<(), ActionError> {
        if rate.name == "boom" {
            return Err(UserError::new("The store is away").into());
        }
        // The version arrives moved forward: the framework does it for a `Crud`.
        RATE.set(rate);
        Ok(())
    }
    async fn delete(&self, _: &str) -> Result<(), ActionError> {
        Ok(())
    }
}

#[tokio::test]
async fn a_drawer_drawn_again_still_has_the_version_it_was_opened_with() {
    RATE.set(Rate { id: "r1".into(), name: "Summer".into(), version: 1 });
    let mateu = Mateu::new().page::<Rates>().log(|_| {}).build().unwrap();
    let opened = say(&mateu, json!({"route": "/rates", "actionId": "view", "parameters": {"id": "r1"}})).await;
    let mut form = drawer(&opened).clone();
    for name in ["", "boom", "boom"] {
        let failed = say(&mateu, from_drawer("/rates", "save", &form, json!({"name": name}))).await;
        form = drawer(&failed).clone();
        assert_eq!(RATE.with_borrow(|r| r.version), 1);
    }
    // Somebody else saves: the form drawn again is still of the version it was opened with.
    RATE.set(Rate { id: "r1".into(), name: "Winter".into(), version: 2 });
    let told = say(&mateu, from_drawer("/rates", "save", &form, json!({"name": "Spring"}))).await.to_string();
    assert!(told.contains("changed while you were editing"), "{told}");
    assert_eq!(RATE.with_borrow(|r| (r.name.clone(), r.version)), ("Winter".into(), 2));
    // The dialog's Reload shows theirs in the drawer; Overwrite goes on from the stored version.
    let parameters = json!({"_conflictDialog": true});
    let mut reload = from_drawer("/rates", "cancel-edit", &form, json!({"name": "Spring"}));
    reload["parameters"] = parameters;
    let reloaded = say(&mateu, reload).await.to_string();
    assert!(reloaded.contains("CloseModal") && reloaded.contains("Winter"), "{reloaded}");
    let mut over = from_drawer("/rates", "save", &form, json!({"name": "Spring"}));
    over["parameters"] = json!({"_conflictDialog": true, "_forceOverwrite": true});
    say(&mateu, over).await;
    assert_eq!(RATE.with_borrow(|r| (r.name.clone(), r.version)), ("Spring".into(), 3));
}

#[ui("/locked-rates", title = "Rates")]
#[derive(Default)]
struct LockedRates;
impl Crud for LockedRates {
    type Row = Rate;
    async fn fetch(&self, _: &str) -> Result<Vec<Rate>, ActionError> {
        Ok(vec![RATE.with_borrow(Clone::clone)])
    }
    async fn get(&self, _: &str) -> Result<Option<Rate>, ActionError> {
        Ok(Some(RATE.with_borrow(Clone::clone)))
    }
    async fn save(&self, rate: Rate) -> Result<(), ActionError> {
        RATE.set(rate);
        Ok(())
    }
    async fn delete(&self, _: &str) -> Result<(), ActionError> {
        Ok(())
    }
}

/// The version of a `Crud`'s record: compared on save, and moved forward by the framework.
#[tokio::test]
async fn the_version_of_a_cruds_record_guards_its_save() {
    let mateu = Mateu::new().page::<LockedRates>().log(|_| {}).build().unwrap();
    let stored = |v| RATE.set(Rate { id: "r1".into(), name: "Summer".into(), version: v });
    let press = |action: &str, name: &str, version: Value, parameters: Value| {
        json!({"route": "/locked-rates/r1/edit", "actionId": action, "parameters": parameters,
               "componentState": {"id": "r1", "name": name, "version": version}})
    };
    let now = || RATE.with_borrow(|r| (r.name.clone(), r.version));

    stored(1);
    say(&mateu, press("save", "Theirs", json!(1), json!({}))).await;
    assert_eq!(now(), ("Theirs".into(), 2));
    let told = say(&mateu, press("save", "Mine", json!(1), json!({}))).await.to_string();
    assert!(told.contains("changed while you were editing") && told.contains("cancel-edit"), "{told}");
    assert_eq!(now(), ("Theirs".into(), 2));
    let reloaded = say(&mateu, press("cancel-edit", "Mine", json!(1), json!({"_conflictDialog": true}))).await;
    assert!(reloaded.to_string().contains("CloseModal"), "{reloaded}");
    let over = say(&mateu, press("save", "Mine", json!(1), json!({"_conflictDialog": true, "_forceOverwrite": true}))).await;
    assert!(over.to_string().contains("CloseModal"), "{over}");
    assert_eq!(now(), ("Mine".into(), 3));

    // A version ahead of the stored one, or missing, is saved from the stored one.
    stored(4);
    say(&mateu, press("save", "a", json!("999"), json!({}))).await;
    assert_eq!(now(), ("a".into(), 5));
    say(&mateu, press("save", "b", Value::Null, json!({}))).await;
    assert_eq!(now(), ("b".into(), 6));
}

#[model]
#[derive(Default, Clone)]
struct Ticket {
    id: String,
    title: String,
    #[field(version)]
    version: i64,
}

static TICKET: std::sync::Mutex<Option<Ticket>> = std::sync::Mutex::new(None);
fn ticket() -> Ticket {
    TICKET.lock().unwrap().clone().unwrap_or_default()
}

/// The version is the guard of two people editing the same record; the save moves it forward.
#[ui("/editable-tickets", title = "Tickets")]
#[derive(Default)]
struct EditableTickets;
impl List for EditableTickets {
    type Row = Ticket;
    type Filters = NoFilters;
    async fn search(&self, _: Query<NoFilters>) -> Result<Found<Ticket>, ActionError> {
        Ok(vec![ticket()].into())
    }
}
impl Editable for EditableTickets {
    type Editor = Ticket;
    async fn edit(&self, _: &str) -> Result<Option<Ticket>, ActionError> {
        Ok(Some(ticket()))
    }
    async fn save(&self, edited: Ticket) -> Result<Option<String>, ActionError> {
        let id = edited.id.clone();
        *TICKET.lock().unwrap() = Some(Ticket { version: edited.version + 1, ..edited });
        Ok(Some(id))
    }
}

#[tokio::test]
async fn the_version_of_an_editables_editor_guards_its_save() {
    let mateu = Mateu::new().page::<EditableTickets>().log(|_| {}).build().unwrap();
    let stored = |v| *TICKET.lock().unwrap() = Some(Ticket { id: "t1".into(), title: "Leak".into(), version: v });
    let press = |action: &str, title: &str, version: Value, parameters: Value| {
        json!({"route": "/editable-tickets/t1/edit", "actionId": action, "parameters": parameters,
               "componentState": {"id": "t1", "title": title, "version": version}})
    };
    let now = || (ticket().title, ticket().version);

    stored(1);
    say(&mateu, press("save", "Leak in 204", json!(1), json!({}))).await;
    assert_eq!(now(), ("Leak in 204".into(), 2));

    // The second one opened it before that save: told, and nothing is written.
    let told = say(&mateu, press("save", "Broken tap", json!(1), json!({}))).await.to_string();
    assert!(told.contains("changed while you were editing") && told.contains("cancel-edit"), "{told}");
    assert_eq!(now(), ("Leak in 204".into(), 2));

    // Reload closes the dialog; Overwrite goes on from the stored version, not from the old one.
    let reloaded = say(&mateu, press("cancel-edit", "Broken tap", json!(1), json!({"_conflictDialog": true}))).await;
    assert!(reloaded.to_string().contains("CloseModal"), "{reloaded}");
    let over = say(&mateu, press("save", "Broken tap", json!(1), json!({"_conflictDialog": true, "_forceOverwrite": true}))).await;
    assert!(over.to_string().contains("CloseModal"), "{over}");
    assert_eq!(now(), ("Broken tap".into(), 3));

    // A version ahead of the stored one, or missing, is saved from the stored one.
    stored(4);
    say(&mateu, press("save", "a", json!("999"), json!({}))).await;
    assert_eq!(now(), ("a".into(), 5));
    say(&mateu, press("save", "b", Value::Null, json!({}))).await;
    assert_eq!(now(), ("b".into(), 6));
}
