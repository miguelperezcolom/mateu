//! `lists-in-tabs/{editable-now,page-calls}.json`, as `editableNow.test.ts` and `pageCalls.test.ts`: what the user cannot
//! change is not the request's to say, for the lists of a page, the calls made for it and its buttons.
//!
//! Left out of `editable-now`, by name: the kinds `notice` and `text` (no such fields); the `unlocks` whose `asks` is null
//! (a page with no signature is not asked to be loaded again); `fails` (there are no setters); and `markers` (the list
//! of TypeScript's decorators).
//!
//! The query of an address is read by nobody here, so a request that says something in it is the honest one.

use crate::support::*;
use mateu::definitions::Fetched;
use mateu::prelude::*;
use mateu::{Mateu, RequestContext, Route};
use serde_json::{Value, json};

#[model]
#[derive(Default)]
struct LockRow {
    id: String,
}
#[model]
#[derive(Default)]
struct LockRows {
    booking_id: String,
}
impl Crud for LockRows {
    type Row = LockRow;
    async fn fetch(&self, _: &str) -> Result<Vec<LockRow>, ActionError> {
        did(format!("listed {}", self.booking_id));
        Ok(vec![])
    }
    async fn get(&self, _: &str) -> Result<Option<LockRow>, ActionError> {
        Ok(None)
    }
    async fn save(&self, _: LockRow) -> Result<(), ActionError> {
        Ok(())
    }
    async fn delete(&self, _: &str) -> Result<(), ActionError> {
        Ok(())
    }
}

macro_rules! locks {
    ($($kind:literal $name:ident [$($class:meta),*] [$look:meta] { $($hook:item)* })*) => {
        $(
            $(#[$class])*
            struct $name {
                #[$look]
                booking_id: String,
                #[field(rest_options(url = "http://up.test/now/${state.bookingId}", proxy = true))]
                option: String,
                #[field(subresource)]
                rows: LockRows,
            }
            impl Default for $name {
                fn default() -> Self {
                    Self { booking_id: "A".into(), option: String::new(), rows: LockRows::default() }
                }
            }
            impl mateu::Page for $name { $($hook)* }
            #[actions]
            impl $name {
                #[button("Pay", enabled_when = "state.bookingId == 'B'", disabled_reason = "not for it")]
                fn pay(&self) {
                    did("pay");
                }
            }
        )*
        const KINDS: &[&str] = &[$($kind),*];
        fn locks() -> Mateu {
            fetching(Mateu::new())$(.page::<$name>())*.page::<LockForm>().page::<ShutField>().page::<ShutRole>().page::<ShutClass>()
                .route(Route::to::<Calls>("calls/page/:parentId")).route(Route::to::<Derived>("calls/slot/:slot")).secret("s3cret").log(|_| {}).build().unwrap()
        }
    };
}
locks! {
    "free" Free [ui("/now/free")] [field(priority = 1)] {}
    "readOnly" ReadOnlyOne [ui("/now/readOnly")] [field(read_only)] {}
    "plainText" PlainTextOne [ui("/now/plainText")] [field(plain_text)] {}
    "disabled" DisabledOne [ui("/now/disabled")] [field(disabled)] {}
    "hidden" HiddenOne [ui("/now/hidden")] [field(hidden)] {}
    "generatedValue" Generated [ui("/now/generatedValue")] [field(generated_value)] {}
    "editableOnlyWhenCreating" OnlyCreating [ui("/now/editableOnlyWhenCreating")] [field(editable_only_when_creating)] {}
    "readOnlyUnless" Unless [ui("/now/readOnlyUnless")] [field(read_only_unless(roles = ["boss"]))] {}
    "disabledUnless" DisabledUnless [ui("/now/disabledUnless")] [field(disabled_unless(roles = ["boss"]))] {}
    "eyesOnly" Eyes [ui("/now/eyesOnly")] [field(eyes_only(roles = ["boss"]))] {}
    "badgeStereotype" Badge [ui("/now/badgeStereotype")] [field(stereotype = "badge")] {}
    "dense" Dense [ui("/now/dense")] [field(section("One", dense = true))] {}
    "propertyList" Properties [ui("/now/propertyList")] [field(section("One", property_list = true))] {}
    "readOnlyClass" ReadOnlyClass [ui("/now/readOnlyClass", read_only)] [field(priority = 1)] {}
    "readOnlyUnlessClass" UnlessClass [ui("/now/readOnlyUnlessClass", read_only_unless(roles = ["boss"]))] [field(priority = 1)] {}
    "readOnlySupplier" ReadOnlySupplied [ui("/now/readOnlySupplier")] [field(priority = 1)] { fn is_read_only(&self, name: &str) -> bool { name == "bookingId" } }
    "visibilitySupplier" HiddenSupplied [ui("/now/visibilitySupplier")] [field(priority = 1)] { fn is_hidden(&self, name: &str) -> bool { name == "bookingId" } }
    "disabledSupplier" DisabledSupplied [ui("/now/disabledSupplier")] [field(priority = 1)] { fn is_disabled(&self, name: &str) -> bool { name == "bookingId" } }
    "stereotypeSupplier" ShownSupplied [ui("/now/stereotypeSupplier")] [field(priority = 1)] { fn stereotype_of(&self, name: &str) -> Option<String> { (name == "bookingId").then(|| "plainText".into()) } }
}

fn fetching(app: mateu::MateuBuilder) -> mateu::MateuBuilder {
    app.fetcher(|call| {
        did(format!("call {}", call.url.trim_start_matches("http://up.test")));
        async { Ok(Fetched { status: 200, body: "[]".into() }) }
    })
}

async fn send(mateu: &Mateu, role: &str, route: &str, action: &str, state: &Value, parameters: &Value) -> Option<Value> {
    let body = json!({"route": route, "consumedRoute": route, "actionId": action, "componentState": state, "parameters": parameters});
    let identity = (!role.is_empty()).then(|| mateu::Identity::named(role).roles([role]));
    mateu.answer(&body, &RequestContext { identity, ..RequestContext::default() }).await.ok()
}
fn drawn(answer: &Option<Value>) -> Value {
    answer.as_ref().unwrap()["fragments"][0]["component"]["initialData"].clone()
}
fn options() -> Value {
    json!({"_sourceKind": "options", "_sourceId": "option"})
}

#[tokio::test]
async fn what_is_drawn_with_no_input_is_not_the_requests_to_say() {
    let table = table("lists-in-tabs/editable-now");
    let mateu = locks();
    // There are no such fields in this backend.
    let missing = ["notice", "text"];
    let kinds: Vec<_> = list(&table["locks"]["kinds"]).iter().filter_map(Value::as_str).filter(|k| !missing.contains(k)).collect();
    assert!(kinds.len() == KINDS.len() - 1 && kinds.iter().all(|k| KINDS.contains(k)), "{kinds:?}");
    let mut wrong = vec![];
    for kind in KINDS {
        let route = format!("/now/{kind}");
        let page = drawn(&send(&mateu, "", &route, "", &json!({}), &json!({})).await);
        let mut unsigned = page.clone();
        unsigned.as_object_mut().unwrap().remove("_pageSeal");
        for over in [page, unsigned, json!({})] {
            let state = extended(&over, &json!({"bookingId": "B"}));
            done();
            send(&mateu, "", &route, "__restfetch__", &state, &options()).await;
            send(&mateu, "", &route, "pay", &state, &json!({})).await;
            let mut got = done();
            let again = send(&mateu, "", &route, "", &state, &json!({})).await.unwrap();
            if let Some((at, state)) = island(&again, "LockRows") {
                send(&mateu, "", &at, "search", &state, &json!({})).await;
            }
            got.extend(done());
            let expected: &[&str] = if *kind == "free" { &["call /now/B", "pay", "listed B"] } else { &["call /now/A", "listed A"] };
            if got != expected {
                wrong.push(format!("{kind}: {got:?}"));
            }
        }
    }
    // Nothing of what one can edit is kept for another.
    for (role, of) in [("boss", "B"), ("", "A"), ("boss", "B")] {
        done();
        send(&mateu, role, "/now/readOnlyUnless", "__restfetch__", &json!({"bookingId": "B"}), &options()).await;
        assert_eq!(done(), [format!("call /now/{of}")]);
    }
    assert!(wrong.is_empty(), "{}", wrong.join("\n"));
}

macro_rules! sectioned {
    ($name:ident $part:ident $route:literal [$look:meta] $(#[$class:meta])*) => {
        $(#[$class])*
        struct $part {
            r#ref: String,
        }
        impl Default for $part {
            fn default() -> Self {
                Self { r#ref: "A".into() }
            }
        }
        #[ui($route)]
        #[derive(Default)]
        struct $name {
            #[$look]
            section: $part,
            #[field(rest_options(url = "http://up.test/now/${state.section.ref}", proxy = true))]
            option: String,
        }
    };
}
sectioned!(ShutField PartOfField "/now/readOnlyField" [field(read_only)] #[model]);
sectioned!(ShutClass PartOfClass "/now/readOnlySection" [field(priority = 1)] #[model(read_only)]);
sectioned!(ShutRole PartOfRole "/now/readOnlyUnlessField" [field(read_only_unless(roles = ["boss"]))] #[model]);

#[ui("/now/form")]
struct LockForm {
    other: bool,
    one: String,
    left: String,
    right: String,
    note: String,
    #[field(read_only)]
    admin: bool,
    #[field(read_only)]
    confirmed: bool,
    address: String,
    discount: String,
    two: String,
    three: String,
    #[field(rest_options(url = "http://up.test/${state.address}/${state.discount}/${state.two}/${state.three}/${state.left}/${state.right}/b", proxy = true))]
    option: String,
}
impl Default for LockForm {
    fn default() -> Self {
        let empty = String::new;
        Self {
            other: false,
            one: empty(),
            left: empty(),
            right: empty(),
            note: empty(),
            admin: false,
            confirmed: false,
            address: "home".into(),
            discount: "none".into(),
            two: "2".into(),
            three: "3".into(),
            option: empty(),
        }
    }
}
impl mateu::Page for LockForm {
    fn is_read_only(&self, field: &str) -> bool {
        match field {
            "address" => self.confirmed || !self.other,
            "discount" => !self.admin,
            "two" => self.one != "go",
            "three" => self.two != "go",
            "left" => !self.right.is_empty(),
            "right" => !self.left.is_empty(),
            _ => false,
        }
    }
}
#[actions]
impl LockForm {
    #[button("Confirm")]
    fn confirm(&mut self) -> mateu::Effect {
        self.confirmed = true;
        mateu::Effect::Refresh
    }
}

#[tokio::test]
async fn what_the_page_locks_is_asked_with_what_the_request_says() {
    let table = table("lists-in-tabs/editable-now");
    let mateu = locks();
    let mut wrong = vec![];
    for case in list(&table["unlocks"]["cases"]) {
        // A page with no signature is not asked to be loaded again: what it had before `confirm` could be sent as well.
        if case["asks"].is_null() {
            continue;
        }
        let mut state = json!({});
        if case["drawn"] != false {
            state = drawn(&send(&mateu, "", "/now/form", "", &json!({}), &json!({})).await);
        }
        if let Some(after) = case["after"].as_str() {
            state = drawn(&send(&mateu, "", "/now/form", after, &state, &json!({})).await);
        }
        if case["token"] == false {
            state.as_object_mut().unwrap().remove("_pageSeal");
        }
        done();
        send(&mateu, "", "/now/form", "__restfetch__", &extended(&state, &case["state"]), &options()).await;
        let got = done();
        if got != [format!("call /{}", case["asks"].as_str().unwrap())] {
            wrong.push(format!("{}: {got:?}", case["name"]));
        }
    }
    assert!(wrong.is_empty(), "{}", wrong.join("\n"));
    for route in ["/now/readOnlyField", "/now/readOnlySection", "/now/readOnlyUnlessField"] {
        for state in [json!({"section": {"ref": "B"}}), json!({"section-ref": "B"}), json!({"section": {"ref": "B"}, "section-ref": "B"})] {
            done();
            send(&mateu, "", route, "__restfetch__", &state, &options()).await;
            assert_eq!(done(), ["call /now/A"], "{route} {state}");
        }
    }
}

#[model]
struct CallSection {
    #[field(read_only)]
    r#ref: String,
    text: String,
}
impl Default for CallSection {
    fn default() -> Self {
        Self { r#ref: "in".into(), text: String::new() }
    }
}
#[model]
struct Calls {
    #[field(read_only)]
    parent_id: String,
    #[field(read_only)]
    status: String,
    note: String,
    section: CallSection,
    #[field(rest_options(url = "http://up.test/${state.parentId}/${state.status}/${state.note}/${state.section.ref}/${state.extra}", proxy = true))]
    option: String,
}
impl Default for Calls {
    fn default() -> Self {
        Self { parent_id: String::new(), status: "closed".into(), note: String::new(), section: CallSection::default(), option: String::new() }
    }
}
#[actions]
impl Calls {
    #[button("Reopen")]
    fn reopen(&mut self) -> mateu::Effect {
        self.status = "open".into();
        mateu::Effect::Refresh
    }
    #[button("Pay", enabled_when = "state.status == 'open'", disabled_reason = "closed")]
    fn pay(&self) {
        did("pay");
    }
}

#[model]
#[derive(Default)]
struct Derived {
    slot: String,
    #[field(read_only)]
    booking_id: String,
    #[field(read_only)]
    trip_id: String,
    #[field(rest_options(url = "http://up.test/derived/${state.bookingId}/${state.tripId}", proxy = true))]
    option: String,
}
impl mateu::Page for Derived {
    fn opened(&mut self, _: &RequestContext) {
        if self.booking_id.is_empty() {
            let (booking, trip) = if self.slot == "1" { ("A", "T1") } else { ("B", "T2") };
            (self.booking_id, self.trip_id) = (booking.into(), trip.into());
        }
    }
}
#[actions]
impl Derived {
    #[button("Pay", enabled_when = "state.bookingId == 'B'", disabled_reason = "closed")]
    fn pay(&self) {
        did("pay");
    }
}

#[tokio::test]
async fn a_call_is_made_for_what_the_page_says() {
    let table = table("lists-in-tabs/page-calls");
    let mateu = locks();
    let mut wrong = vec![];
    let (at, slot) = ("/calls/page/A", "/calls/slot/1");
    let page = drawn(&send(&mateu, "", at, "", &json!({}), &json!({})).await);
    for case in list(&table["calls"]) {
        for over in [json!({}), page.clone()] {
            done();
            send(&mateu, "", at, "__restfetch__", &extended(&over, &case["state"]), &extended(&options(), &case["parameters"])).await;
            let got = done();
            if got != [format!("call {}", case["asks"].as_str().unwrap())] {
                wrong.push(format!("{}: {got:?}", case["name"]));
            }
        }
    }
    done();
    for claimed in [json!({"status": "open"}), extended(&page, &json!({"status": "open"})), page.clone(), json!({})] {
        send(&mateu, "", at, "pay", &claimed, &json!({})).await;
        assert!(done().is_empty(), "{claimed}");
    }
    let reopened = drawn(&send(&mateu, "", at, "reopen", &page, &json!({})).await);
    send(&mateu, "", at, "pay", &reopened, &json!({})).await;
    assert_eq!(done(), ["pay"]);

    let page = drawn(&send(&mateu, "", slot, "", &json!({}), &json!({})).await);
    for case in list(&table["derived"]["requests"]) {
        let mut state = if case["drawn"] == true { page.clone() } else { json!({}) };
        if case["token"] == false {
            state.as_object_mut().unwrap().remove("_pageSeal");
        }
        let state = extended(&state, &case["state"]);
        done();
        send(&mateu, "", slot, "__restfetch__", &state, &options()).await;
        send(&mateu, "", slot, "pay", &state, &json!({})).await;
        let got = done();
        if got != [format!("call {}", table["derived"]["asks"].as_str().unwrap())] {
            wrong.push(format!("derived, {}: {got:?}", case["name"]));
        }
    }
    assert!(wrong.is_empty(), "{}", wrong.join("\n"));
}

#[tokio::test]
async fn a_page_with_no_class_locks_too() {
    let table = table("lists-in-tabs/editable-now");
    let yaml = &table["yaml"];
    let free = yaml["free"].as_str().unwrap();
    let kinds: Vec<_> = list(&yaml["kinds"]).iter().map(|k| k.as_str().unwrap()).chain([free]).collect();
    assert_eq!(kinds.len(), 4);
    for kind in kinds {
        let lock = if kind == free { "required: false".into() } else { yaml["lock"].as_str().unwrap().replace("<kind>", kind) };
        let field = yaml["field"].as_str().unwrap().replace("<lock>", &lock);
        let route = format!("now-yaml-{kind}");
        let routes = format!("type: Routes\nroutes:\n  - {{route: {route}, layout: {route}.yaml, state: {{bookingId: A}}}}\n");
        let source = r#"{url: "http://up.test/now/${state.bookingId}", method: GET, proxy: true}"#;
        let actions = format!("actions:\n  - id: load\n    restAction:\n      source: {source}\n");
        let page = format!("{actions}layout:\n  type: VerticalLayout\n  content:\n    - {field}\n");
        let mateu = with_files(fetching(Mateu::new()), [("routes.yaml".to_string(), routes), (format!("{route}.yaml"), page)]).unwrap();
        let load = json!({"_sourceKind": "action", "_sourceId": "load"});
        let b = json!({"bookingId": "B"});
        // Somebody signed in with no role that matters, nobody at all, and who has it.
        for role in ["u", "", "boss"] {
            for (state, parameters) in [(&b, json!({})), (&json!({}), json!({})), (&json!({"bookingId": "A"}), b.clone())] {
                let says_b = *state == b || parameters == b;
                let asks = if kind != free && role != "boss" {
                    "A"
                } else if says_b {
                    "B"
                } else {
                    ""
                };
                done();
                send(&mateu, role, &format!("/{route}"), "__restfetch__", state, &extended(&load, &parameters)).await;
                assert_eq!(done(), [format!("call /now/{asks}")], "{kind} for {role:?}: {state} {parameters}");
            }
        }
    }
}
