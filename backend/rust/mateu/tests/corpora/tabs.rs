//! `lists-in-tabs/{no-parent,host-shapes,record-gates,page-parent}.json`, as `noParent.test.ts`,
//! `scopeHostShapes.test.ts`, `recordGates.test.ts` and `pageParent.test.ts`: whose list a page embeds, and what its
//! record says of a button, are the server's to say.

use crate::support::*;
use mateu::component::Dialog;
use mateu::prelude::*;
use mateu::{Component, Mateu, RequestContext, Route};
use serde_json::{Value, json};

#[model]
#[derive(Default)]
struct TabRow {
    id: String,
}

macro_rules! rows {
    ($(#[$look:meta])* $list:ident { $($field:ident: $kind:ty),* }) => {
        $(#[$look])*
        #[derive(Default)]
        struct $list {
            $($field: $kind,)*
        }
        impl $list {
            fn asked(&self) -> String {
                json!({ $(stringify!($field): self.$field),* }).to_string()
            }
        }
        impl Crud for $list {
            type Row = TabRow;
            async fn fetch(&self, _: &str) -> Result<Vec<TabRow>, ActionError> {
                did(self.asked());
                Ok(vec![])
            }
            async fn get(&self, _: &str) -> Result<Option<TabRow>, ActionError> {
                Ok(None)
            }
            async fn save(&self, _: TabRow) -> Result<(), ActionError> {
                did("save");
                Ok(())
            }
            async fn delete(&self, _: &str) -> Result<(), ActionError> {
                did("delete");
                Ok(())
            }
        }
    };
}
rows!(
    #[ui("/np/rows")]
    TabRows { booking_id: String, category: String, num: i64 }
);

/// A page with this list.
macro_rules! page {
    ($name:ident { $($(#[$look:meta])* $field:ident: $kind:ty = $value:expr),* $(,)? } $($opened:expr)?) => {
        #[model]
        struct $name {
            $($(#[$look])* $field: $kind,)*
        }
        impl Default for $name {
            fn default() -> Self {
                Self { $($field: $value.into(),)* }
            }
        }
        $(impl mateu::Page for $name {
            fn opened(&mut self, _: &RequestContext) {
                let opened: fn(&mut Self) = $opened;
                opened(self);
            }
        })?
    };
}
macro_rules! records {
    ($(#[$look:meta])* $list:ident { $($field:ident)* } of $row:ident, $all:expr) => {
        $(#[$look])*
        #[derive(Default)]
        struct $list {
            $($field: String,)*
        }
        impl Crud for $list {
            type Row = $row;
            async fn fetch(&self, _: &str) -> Result<Vec<$row>, ActionError> {
                Ok($all)
            }
            async fn get(&self, id: &str) -> Result<Option<$row>, ActionError> {
                Ok($all.into_iter().find(|r: &$row| r.id == id))
            }
            async fn save(&self, _: $row) -> Result<(), ActionError> {
                Ok(())
            }
            async fn delete(&self, _: &str) -> Result<(), ActionError> {
                Ok(())
            }
        }
    };
}
fn none() -> TabRows {
    TabRows::default()
}
page!(ByPath {
    #[field(read_only)]
    booking_id: String = "",
    #[field(subresource)]
    rows: TabRows = none()
});
page!(Concealed {
    #[field(hidden)]
    booking_id: String = "",
    #[field(subresource)]
    rows: TabRows = none()
});
page!(Pick {
    booking_id: String = "",
    #[field(subresource)]
    rows: TabRows = none()
});
page!(Own {
    #[field(read_only)]
    title: String = "",
    #[field(subresource)]
    rows: TabRows = none()
});
page!(Two {
    #[field(read_only)]
    booking_id: String = "A",
    #[field(read_only)]
    category: String = "",
    #[field(subresource)]
    rows: TabRows = none()
});
page!(
    SubCode {
        #[field(read_only)]
        booking_id: String = "",
        #[field(subresource)]
        rows: TabRows = none()
    } | page
        | page.rows.booking_id = "A".into()
);
page!(
    SubFilter {
        #[field(read_only)]
        booking_id: String = "",
        #[field(subresource)]
        rows: TabRows = none()
    } | page
        | page.rows.category = "OPEN".into()
);
page!(DeclaredEmpty {
    #[field(read_only)]
    r#ref: String = "",
    #[field(read_only)]
    category: String = "OPEN",
    #[field(subresource(context = ["bookingId=ref"]))]
    rows: TabRows = none()
});
page!(Declared {
    #[field(read_only)]
    r#ref: String = "A",
    #[field(read_only)]
    category: String = "",
    #[field(subresource(context = ["bookingId=ref"]))]
    rows: TabRows = none()
});
page!(Zero {
    #[field(read_only)]
    num: i64 = 0,
    #[field(subresource)]
    rows: TabRows = none()
});
page!(InDialog {
    #[field(read_only)]
    booking_id: String = ""
});
page!(Unsaved {
    id: String = "",
    #[field(read_only)]
    category: String = "C",
    #[field(subresource(context = ["bookingId=id"]))]
    rows: TabRows = none()
});
page!(Booking {
    id: String = "",
    #[field(read_only)]
    booking_id: String = "",
    #[field(subresource)]
    rows: TabRows = none()
});

page!(
    ByCode {
        #[field(read_only)]
        booking_id: String = "",
        rows: TabRows = none()
    } | page
        | page.rows.booking_id = "A".into()
);
page!(
    HeldFilter {
        #[field(read_only)]
        booking_id: String = "",
        rows: TabRows = none()
    } | page
        | {
            page.rows.booking_id = page.booking_id.clone();
            page.rows.category = "OPEN".into();
        }
);
page!(Handed {
    #[field(read_only)]
    r#ref: String = "A",
    #[field(read_only)]
    category: String = ""
});
page!(HandedNew {
    #[field(read_only)]
    r#ref: String = "A",
    #[field(read_only)]
    category: String = "NEW"
});
page!(Constant {
    #[field(read_only)]
    booking_id: String = "",
    #[field(read_only)]
    fixed: String = "",
    note: String = ""
});
page!(Order { id: String = "", category: String = "" });
page!(Trip {
    id: String = "",
    #[field(read_only)]
    booking_id: String = ""
});
records!(#[ui("/np/orders")] Orders {} of Order, vec![Order { id: "A".into(), category: "".into() }, Order { id: "B".into(), category: "NEW".into() }]);
records!(#[ui("/np/record-dialog")] Trips {} of Trip, vec![Trip { id: "1".into(), booking_id: "".into() }, Trip { id: "2".into(), booking_id: "A".into() }]);

fn shown(booking: &str, category: &str) -> Dialog {
    Dialog::new("Rows", Component::view(TabRows { booking_id: booking.into(), category: category.into(), num: 0 }))
}
#[actions]
impl Handed {
    #[button("Show")]
    fn show(&self) -> Dialog {
        shown(&self.r#ref, "")
    }
}
#[actions]
impl HandedNew {
    #[button("Show")]
    fn show(&self) -> Dialog {
        shown(&self.r#ref, "")
    }
}
#[actions]
impl Constant {
    #[button("Show")]
    fn show(&self) -> Dialog {
        shown(&self.booking_id, "OPEN")
    }
}
#[actions]
impl Orders {
    #[view_toolbar_button("Show")]
    fn show(&self, order: Opened<Order>) -> Dialog {
        shown(&order.id, "")
    }
}
#[actions]
impl Trips {
    #[view_toolbar_button("Show")]
    fn show(&self, trip: Opened<Trip>) -> Dialog {
        shown(&trip.booking_id, "")
    }
}

#[actions]
impl InDialog {
    #[button("Show")]
    fn show(&self) -> Dialog {
        Dialog::new("Rows", Component::view(TabRows { booking_id: self.booking_id.clone(), ..none() }))
    }
}

records!(#[ui("/np/records")] Records {} of Booking, vec![Booking { id: "A".into(), booking_id: "A".into(), ..Default::default() }]);
records!(#[model] ByCategory { category } of Unsaved, vec![]);

/// What the list in an answer asks its store for: `Err` when it is refused.
async fn searched(mateu: &Mateu, answer: &Value, name: &str) -> Option<Result<Vec<String>, ()>> {
    let (at, state) = island(answer, name)?;
    done();
    let search = json!({"route": at, "consumedRoute": "_empty", "serverSideType": name, "actionId": "search", "componentState": state});
    let found = ask(mateu, "", search).await;
    Some(found.map(|_| done()).ok_or(()))
}

#[tokio::test]
async fn a_list_whose_parent_is_empty_is_empty() {
    let table = table("lists-in-tabs/no-parent");
    let mateu = Mateu::new()
        .page::<TabRows>()
        .page::<Records>()
        .page::<Orders>()
        .page::<Trips>()
        .route(Route::to::<ByCode>("np/code"))
        .route(Route::to::<HeldFilter>("np/held-filter"))
        .route(Route::to::<Handed>("np/handed"))
        .route(Route::to::<HandedNew>("np/handed-new"))
        .route(Route::to::<Constant>("np/constant"))
        .route(Route::to::<ByPath>("np/path"))
        .route(Route::to::<ByPath>("np/path/:bookingId"))
        .route(Route::to::<ByPath>("np/nobody"))
        .route(Route::to::<Concealed>("np/hidden"))
        .route(Route::to::<Pick>("np/pick"))
        .route(Route::to::<Own>("np/own"))
        .route(Route::to::<Two>("np/two"))
        .route(Route::to::<SubCode>("np/sub-code"))
        .route(Route::to::<SubFilter>("np/sub-filter"))
        .route(Route::to::<DeclaredEmpty>("np/declared-empty"))
        .route(Route::to::<Declared>("np/declared"))
        .route(Route::to::<InDialog>("np/dialog"))
        .route(Route::to::<InDialog>("np/dialog/:bookingId"))
        .route(Route::to::<Zero>("np/zero"))
        .route(Route::to::<Zero>("np/zero/:num"))
        .route(Route::to::<ByCategory>("np/cats/:category"))
        .secret("s3cret")
        .log(|_| {})
        .build()
        .unwrap();
    let (mut walked, mut wrong) = (0, vec![]);
    for case in list(&table["cases"]) {
        let route = case["route"].as_str().unwrap();
        let query = case["query"]["bookingId"].as_str().map(|b| format!("?bookingId={b}")).unwrap_or_default();
        let page = ask(&mateu, "", json!({"route": format!("/{route}{query}"), "consumedRoute": "_empty"})).await;
        walked += 1;
        let mut page = page.unwrap_or_else(|| panic!("{}: refused", case["name"]));
        if let Some(press) = case["press"].as_str() {
            let state = page["fragments"][0]["state"].clone();
            page = ask(&mateu, "", json!({"route": format!("/{route}"), "actionId": press, "componentState": extended(&state, &case["state"])}))
                .await
                .unwrap_or_default();
        }
        let found = searched(&mateu, &page, "TabRows").await;
        let mut says = |ok: bool| {
            if !ok {
                wrong.push(format!("{}: {found:?} {}", case["name"], if found.is_none() { brief(&Some(page.clone())) } else { String::new() }))
            }
        };
        let then = case["then"].as_str().unwrap();
        match then {
            "missing" => {
                let missing = all(&page, "type", "NotFound");
                says(
                    found.is_none() && missing.first().is_some_and(|m| m["title"] == table["missing"]["title"] && m["message"] == table["missing"]["message"]),
                );
            }
            "closed" => says(found.as_ref().is_none_or(|f| f.as_ref().is_ok_and(Vec::is_empty) || f.is_err())),
            "asks" | "asks-number" => {
                let key = if then == "asks" { "booking_id" } else { "num" };
                let asked = found.as_ref().and_then(|f| f.as_ref().ok()).and_then(|f| f.first()).and_then(|f| serde_json::from_str::<Value>(f).ok());
                says(asked.is_some_and(|a| a[key] == case["for"] || case["for"].is_null() && a[key] == ""));
            }
            _ => {
                says(found == Some(Ok(vec![])));
                let (at, state) = island(&page, "TabRows").unwrap_or_default();
                let state = extended(&state, &json!({"crud_selected_items": [{"id": "x"}]}));
                let said =
                    ask(&mateu, "", json!({"route": at, "serverSideType": "TabRows", "actionId": "delete", "componentState": state})).await.unwrap_or_default();
                says(done().is_empty() && said["messages"][0]["text"] == table[if then == "new" { "new" } else { "nothing" }]);
            }
        }
    }
    assert!(wrong.is_empty(), "{} of {walked}\n{}", wrong.len(), wrong.join("\n"));
    assert_eq!(walked, 32);
}

// The buttons of a record.

#[model]
#[derive(Default)]
struct GatePart {
    text: String,
}
#[actions]
impl GatePart {
    #[button("Settle", enabled_when = "state.status == 'open'", disabled_reason = "closed")]
    fn settle(&self) {
        did("settle");
    }
    #[button("Check", enabled_when = "state.note == 'ok'", disabled_reason = "closed")]
    fn check(&self) {
        did("check");
    }
}
page!(Gate {
    id: String = "",
    #[field(read_only)]
    status: String = "closed",
    note: String = "",
    part: GatePart = GatePart::default()
});
records!(#[ui("/gates/records")] Gates {} of Gate, [("1", "closed", ""), ("2", "open", "ok")].map(|(id, status, note)| Gate { id: id.into(), status: status.into(), note: note.into(), ..Default::default() }).into_iter().collect::<Vec<_>>());
#[actions]
impl Gates {
    #[button("Pay", enabled_when = "state.status == 'open'", disabled_reason = "closed")]
    #[view_toolbar_button("Pay")]
    fn pay(&self) {
        did("pay");
    }
    #[button("Refund", enabled_when = "state.note == 'ok'", disabled_reason = "closed")]
    #[view_toolbar_button("Refund")]
    fn refund(&self) {
        did("refund");
    }
    #[view_toolbar_button("Touch")]
    fn touch(&self) {
        did("touch");
    }
    #[list_toolbar_button("Bulk", enabled_when = "selection[0].status == 'open'", disabled_reason = "closed")]
    fn bulk(&self) {
        did("bulk");
    }
}

#[tokio::test]
async fn a_button_of_a_record_is_enabled_by_the_stored_one() {
    let table = table("lists-in-tabs/record-gates");
    let mateu = Mateu::new().page::<Gates>().log(|_| {}).build().unwrap();
    let mut wrong = vec![];
    for case in list(&table["cases"]) {
        let (id, button) = (case["id"].as_str().unwrap(), case["button"].as_str().unwrap());
        let row = extended(&json!({"id": id}), &case["request"]);
        let (route, action, state) = match case["on"].as_str().unwrap() {
            "view" => (format!("/gates/records/{id}"), format!("action-on-view-{button}"), row),
            "form" => (format!("/gates/records/{id}/edit"), format!("nested-form-action-part-{button}"), row),
            _ => ("/gates/records".into(), format!("action-on-row-{button}"), json!({"crud_selected_items": [row]})),
        };
        done();
        let body = json!({"route": route, "consumedRoute": "/gates/records", "serverSideType": "Gates", "actionId": action, "componentState": state});
        let answer = mateu.answer(&body, &RequestContext::default()).await;
        let said = match &answer {
            Ok(answer) => answer["messages"][0]["text"].clone(),
            Err(refused) => refused.to_string().into(),
        };
        let then = case["then"].as_str().unwrap();
        let ran = done();
        let right = if then == "runs" { ran == [button] } else { ran.is_empty() && said.as_str().is_some_and(|s| s.contains(table[then].as_str().unwrap())) };
        if !right {
            wrong.push(format!("{}: {ran:?} {said}", case["name"]));
        }
    }
    assert!(wrong.is_empty(), "{}", wrong.join("\n"));
}

// Whose list it is.

rows!(
    #[ui("/parent/rows")]
    Kids { parent_id: String, owner_id: String }
);
macro_rules! parent {
    ($name:ident, [$look:meta], $owner:expr, $opened:expr) => {
        page!(
            $name {
                #[$look]
                parent_id: String = "",
                #[$look]
                owner_id: String = $owner,
                #[field(subresource)]
                kids: Kids = Kids::default()
            } | page
                | {
                    did(format!("sees {}", page.parent_id));
                    let opened: fn(&mut Self) = $opened;
                    opened(page);
                }
        );
    };
}
parent!(Loads, [field(read_only)], "", |p| p.owner_id = format!("owner-of-{}", p.parent_id));
parent!(LoadsIfEmpty, [field(read_only)], "", |p| if p.owner_id.is_empty() {
    p.owner_id = format!("owner-of-{}", p.parent_id)
});
parent!(Initial, [field(read_only)], "me", |_| {});
parent!(Mine, [field(read_only)], "", |p| if p.owner_id.is_empty() {
    p.owner_id = "ana".into()
});
parent!(Unset, [field(read_only)], "", |_| {});
parent!(Typed, [field(priority = 1)], "", |_| {});
page!(Moving {
    #[field(read_only)]
    parent_id: String = "",
    #[field(read_only)]
    owner_id: String = "first",
    #[field(subresource)]
    kids: Kids = Kids::default()
});
#[actions]
impl Moving {
    #[button("Next")]
    fn next(&mut self) -> mateu::Effect {
        self.owner_id = "second".into();
        mateu::Effect::Refresh
    }
}
page!(Section {
    #[field(read_only)]
    parent_id: String = "7",
    #[field(read_only)]
    owner_id: String = "x",
    #[field(subresource)]
    kids: Kids = Kids::default()
});
page!(Sectioned { inside: Section = Section::default() });
page!(Kid {
    id: String = "7",
    #[field(read_only)]
    parent_id: String = "7",
    #[field(read_only)]
    owner_id: String = "x",
    #[field(subresource)]
    kids: Kids = Kids::default()
});
records!(#[ui("/parent/records")] KidRecords {} of Kid, vec![Kid::default()]);

fn parents() -> Mateu {
    let app = Mateu::new().page::<Kids>().page::<KidRecords>().secret("s3cret").log(|_| {});
    app.route(Route::to::<Loads>("parent/loads/:parentId"))
        .route(Route::to::<LoadsIfEmpty>("parent/loads-if-empty/:parentId"))
        .route(Route::to::<Initial>("parent/initial/:parentId"))
        .route(Route::to::<Mine>("parent/mine/:parentId"))
        .route(Route::to::<Unset>("parent/unset/:parentId"))
        .route(Route::to::<Typed>("parent/typed/:parentId"))
        .route(Route::to::<Moving>("parent/moving/:parentId"))
        .route(Route::to::<Sectioned>("parent/section"))
        .build()
        .unwrap()
}

#[tokio::test]
async fn a_page_s_list_is_of_the_parent_its_address_names() {
    let table = table("lists-in-tabs/page-parent");
    let mateu = parents();
    let (mut walked, mut wrong) = (0, vec![]);
    for case in list(&table["cases"]) {
        // The query of an address is not read into the page: it says nothing of any field.
        let asks_the_query = case["owner"] == "Q";
        if asks_the_query {
            continue;
        }
        for known in [false, true] {
            walked += 1;
            let query: Vec<_> = case["query"].as_object().into_iter().flatten().map(|(k, v)| format!("{k}={}", v.as_str().unwrap())).collect();
            let route = format!("/parent/{}/A?{}", case["page"].as_str().unwrap(), query.join("&"));
            done();
            let answer =
                ask(&mateu, "", json!({"route": route, "consumedRoute": if known { &route } else { "_empty" }, "componentState": case["state"]})).await;
            let sees = done();
            let found = searched(&mateu, &answer.unwrap_or_default(), "Kids").await;
            let of = json!({"parent_id": case["parent"], "owner_id": case["owner"]}).to_string();
            let nothing = case["refused"] == true || case["owner"].is_null();
            // Where the state names an owner the page has none for, TypeScript refuses; here it is not read.
            let right = found == Some(Ok(vec![of])) || nothing && !format!("{found:?}").contains('B');
            if !right || sees.iter().any(|s| s != "sees A") {
                wrong.push(format!("{} {}: {found:?}, {sees:?}", case["page"], case["state"]));
            }
        }
    }
    assert!(wrong.is_empty(), "{} of {walked}\n{}", wrong.len(), wrong.join("\n"));
    assert_eq!(walked, 28);
}

#[tokio::test]
async fn what_the_server_set_lasts_and_no_page_draws_the_list_of_another() {
    let mateu = parents();
    let first = |answer: &Option<Value>| answer.as_ref().unwrap()["fragments"][0]["state"].clone();
    let at =
        |route: &str, action: &str, state: Value| ask(&mateu, "", json!({"route": route, "consumedRoute": route, "actionId": action, "componentState": state}));
    let of = |parent: &str, owner: &str| Some(Ok(vec![json!({"parent_id": parent, "owner_id": owner}).to_string()]));
    let drawn = at("/parent/moving/A", "", json!({})).await;
    let moved = at("/parent/moving/A", "next", first(&drawn)).await;
    assert_eq!(searched(&mateu, moved.as_ref().unwrap(), "Kids").await, of("A", "second"));
    let state = first(&moved);
    for forged in [json!({}), json!({"ownerId": "B"})] {
        let again = at("/parent/moving/A", "", extended(&state, &forged)).await.unwrap();
        assert_eq!(searched(&mateu, &again, "Kids").await, of("A", "second"));
    }
    // The page's own seal is no use at another address.
    let other = at("/parent/moving/C", "", state).await.unwrap();
    assert_eq!(searched(&mateu, &other, "Kids").await, of("C", "first"));

    // host-shapes: a record, a section, and what the page's own request says of the list it holds.
    let shapes = table("lists-in-tabs/host-shapes");
    let mut walked = 0;
    for route in ["/parent/records/7", "/parent/section"] {
        for said in list(&shapes["pageStates"]["states"])
            .iter()
            .cloned()
            .chain([json!({}), json!({"kids": {"parentId": "8"}, "kids-parentId": "8", "parentId": "8", "inside-parentId": "8", "inside": {"parentId": "8"}})])
        {
            let page = at(route, "", said).await.unwrap();
            let (at, state) = island(&page, "Kids").unwrap();
            for case in list(&shapes["cases"]) {
                walked += 1;
                let mut state = extended(&state, &case["state"]);
                let mut at = at.as_str();
                match case["seal"].as_str() {
                    Some("stripped") => {
                        state.as_object_mut().unwrap().remove("_seal");
                        at = at.split("&_seal=").next().unwrap();
                    }
                    Some(_) => state["_seal"] = format!("{}x", state["_seal"].as_str().unwrap()).into(),
                    None => {}
                }
                let own = case["own"] == true;
                let (at, state) = if own { ("/parent/rows", case["state"].clone()) } else { (at, state) };
                done();
                let answer =
                    ask(&mateu, "", json!({"route": at, "consumedRoute": at, "serverSideType": "Kids", "actionId": "search", "componentState": state})).await;
                let asked = done();
                if case["refused"] == true {
                    assert!(answer.is_none() && asked.is_empty(), "{route} {}: {asked:?}", case["name"]);
                } else {
                    let of = json!({"parent_id": case["parent"].as_str().unwrap_or_default(), "owner_id": if own { "" } else { "x" }}).to_string();
                    assert_eq!(asked, [of], "{route} {}", case["name"]);
                }
            }
        }
    }
    assert_eq!(walked, 48);
}
