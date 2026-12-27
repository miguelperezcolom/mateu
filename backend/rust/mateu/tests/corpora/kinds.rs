//! `lists-in-tabs/page-kinds.json`, as `pageKinds.test.ts` and `listPlaces.test.ts`: whose list a page has is said by
//! its address, whatever the kind of the page is and wherever in it the list is.
//!
//! `plain`, `section`, `record` and `renamed-path` are in `tabs.rs`. Left out, by name:
//!
//! - `overview`, `tree`, `tree-list`, `renamed-tree`, `asked-composed`: a page that builds its tree in code shows a list
//!   of its own with `Component::view`, which is the way of `dialog`.
//! - `streamed`: there are no long tasks.
//! - `converted`, `renamed`, `renamed-action`, `switched-off`, `emptied`, `emptied-path`, `flattened`, `derived`,
//!   `changing`, `opened`: they are about a page object the request can fill in part. Here what the caller cannot
//!   change is never read from the request (`locks.rs`), so there is no such page.
//! - `asked-off`, `asked-inside`, `asked-loaded`: the query of an address is read by nobody.
//! - `master-detail`, `master-detail-home`: there is no such page in this backend, as in TypeScript.
//! - `crud-homeless` and `listing-homeless` outside a sub-resource: a list needs an address to be asked at.

use crate::support::*;
use mateu::component::{Dialog, Drawer};
use mateu::prelude::*;
use mateu::{Component, Mateu, RequestContext, Route};
use serde_json::{Value, json};

#[model]
#[derive(Default)]
struct Child {
    id: String,
    parent_id: String,
    move_to: String,
}

macro_rules! crud {
    ($(#[$look:meta])* $list:ident) => {
        $(#[$look])*
        #[derive(Default)]
        struct $list {
            parent_id: String,
        }
        impl Crud for $list {
            type Row = Child;
            async fn fetch(&self, _: &str) -> Result<Vec<Child>, ActionError> {
                did(format!("of {}", self.parent_id));
                Ok(vec![])
            }
            async fn get(&self, id: &str) -> Result<Option<Child>, ActionError> {
                did(format!("get of {}", self.parent_id));
                Ok((id == "c1").then(|| Child { id: "c1".into(), parent_id: "A".into(), ..Child::default() }))
            }
            async fn save(&self, one: Child) -> Result<(), ActionError> {
                did(format!("save {}/{}/{}", self.parent_id, one.parent_id, one.move_to));
                Ok(())
            }
            async fn delete(&self, _: &str) -> Result<(), ActionError> {
                Ok(())
            }
        }
    };
}
macro_rules! listing {
    ($(#[$look:meta])* $list:ident) => {
        $(#[$look])*
        #[derive(Default)]
        struct $list {
            parent_id: String,
        }
        impl List for $list {
            type Row = Child;
            type Filters = NoFilters;
            async fn search(&self, _: Query<NoFilters>) -> Result<Found<Child>, ActionError> {
                did(format!("of {}", self.parent_id));
                Ok(vec![].into())
            }
        }
    };
}
crud!(
    #[ui("/kinds/crud")]
    KindCrud
);
crud!(
    #[model]
    HomelessCrud
);
crud!(
    #[model]
    RoutedChildren
);
listing!(
    #[ui("/kinds/listing")]
    KindListing
);
listing!(
    #[model]
    HomelessListing
);

#[ui("/kinds/wizard", wizard)]
struct KindWizard {
    #[field(step = 1, read_only)]
    parent_id: String,
    #[field(step = 1)]
    name: String,
    #[field(step = 2, subresource)]
    rows: KindCrud,
    #[field(step = 3)]
    done: String,
}
impl Default for KindWizard {
    fn default() -> Self {
        Self { parent_id: "A".into(), name: "n".into(), rows: KindCrud::default(), done: String::new() }
    }
}
impl Wizard for KindWizard {}

/// A page that shows the list in each place, about the field its address names.
macro_rules! places {
    ($list:ident $page:ident $section:ident) => {
        #[model]
        #[derive(Default)]
        struct $section {
            #[field(read_only)]
            parent_id: String,
            #[field(subresource)]
            rows: $list,
        }
        #[model]
        #[derive(Default)]
        struct $page {
            parent_id: String,
            section: $section,
            #[field(subresource)]
            rows: $list,
        }
        impl mateu::Page for $page {
            fn opened(&mut self, _: &RequestContext) {
                self.section.parent_id = self.parent_id.clone();
            }
        }
        #[actions]
        impl $page {
            #[button("Dialog")]
            fn dialog(&self) -> Dialog {
                Dialog::new("d", self.returned())
            }
            #[button("Drawer")]
            fn drawer(&self) -> Drawer {
                Drawer::new("d", self.returned())
            }
            #[button("Returned")]
            fn returned(&self) -> Component {
                Component::view($list { parent_id: self.parent_id.clone() })
            }
        }
    };
}
places!(KindCrud CrudPage CrudSection);
places!(KindListing ListingPage ListingSection);
places!(HomelessCrud HomelessCrudPage HomelessCrudSection);
places!(HomelessListing HomelessListingPage HomelessListingSection);

#[model]
#[derive(Default)]
struct CrudHeld {
    parent_id: String,
    rows: KindCrud,
}
#[model]
#[derive(Default)]
struct ListingHeld {
    parent_id: String,
    rows: KindListing,
}

/// What a page shows inside another.
#[model]
#[derive(Default)]
struct Shown {
    #[field(read_only)]
    parent_id: String,
    #[field(subresource)]
    rows: KindCrud,
}
#[ui("/kinds/editable-view")]
struct Editable {
    #[field(read_only)]
    parent_id: String,
}
impl Default for Editable {
    fn default() -> Self {
        Self { parent_id: "A".into() }
    }
}
impl EditableView for Editable {
    type Record = Shown;
    async fn load(&self, _: &RequestContext) -> Result<Shown, ActionError> {
        Ok(Shown { parent_id: self.parent_id.clone(), ..Shown::default() })
    }
    async fn save(&self, _: Shown, _: &RequestContext) -> Result<(), ActionError> {
        Ok(())
    }
}
#[model]
#[derive(Default)]
struct Collection {
    #[field(read_only)]
    parent_id: String,
}
impl Collection {
    fn embedded(&self) -> Component {
        Component::view(KindCrud { parent_id: self.parent_id.clone() })
    }
}
impl CollectionDetail for Collection {
    type Row = String;
    async fn rows(&self, _: &str, _: &RequestContext) -> Result<Vec<String>, ActionError> {
        Ok(vec!["r1".into()])
    }
    fn id_of(&self, row: &String) -> String {
        row.clone()
    }
    fn title_of(&self, row: &String) -> String {
        row.clone()
    }
    fn detail(&self, _: &String) -> Component {
        self.embedded()
    }
    fn empty_detail(&self) -> Component {
        self.embedded()
    }
}
#[model]
#[derive(Default)]
struct SectionPath {
    parent_id: String,
    section: Shown,
}
impl mateu::Page for SectionPath {
    fn opened(&mut self, _: &RequestContext) {
        self.section.parent_id = self.parent_id.clone();
    }
}

/// A record with a list about its `id`.
macro_rules! unsaved {
    ($route:literal $list:ident $record:ident $rows:ident) => {
        #[model]
        #[derive(Default)]
        struct $record {
            id: String,
            #[field(subresource(context = ["parentId=id"]))]
            rows: $rows,
        }
        #[ui($route)]
        #[derive(Default)]
        struct $list {}
        impl Crud for $list {
            type Row = $record;
            async fn fetch(&self, _: &str) -> Result<Vec<$record>, ActionError> {
                Ok(vec![])
            }
            async fn get(&self, _: &str) -> Result<Option<$record>, ActionError> {
                Ok(None)
            }
            async fn save(&self, _: $record) -> Result<(), ActionError> {
                Ok(())
            }
            async fn delete(&self, _: &str) -> Result<(), ActionError> {
                Ok(())
            }
        }
    };
}
unsaved!("/states/unsaved" NewRecord Unsaved KindCrud);
unsaved!("/states/unsaved-too" NewRecordToo UnsavedToo HomelessCrud);

fn server() -> Mateu {
    let app = Mateu::new()
        .page::<KindCrud>()
        .page::<KindListing>()
        .page::<KindWizard>()
        .page::<Editable>()
        .page::<NewRecord>()
        .page::<NewRecordToo>()
        .secret("s3cret")
        .log(|_| {});
    app.route(Route::to::<Collection>("kinds/collection-detail/:parentId"))
        .route(Route::to::<SectionPath>("kinds/section-path/:parentId"))
        .route(Route::to::<CrudPage>("places/crud/:parentId"))
        .route(Route::to::<CrudHeld>("held/crud/:parentId"))
        .route(Route::to::<ListingPage>("places/listing/:parentId"))
        .route(Route::to::<ListingHeld>("held/listing/:parentId"))
        .route(Route::to::<HomelessCrudPage>("places/crud-homeless/:parentId"))
        .route(Route::to::<HomelessListingPage>("places/listing-homeless/:parentId"))
        .route(Route::to::<RoutedChildren>("family/:parentId/children"))
        .build()
        .unwrap()
}

/// Every list of this type in an answer, by where to ask it and with what.
fn islands(answer: &Value, name: &str) -> Vec<(String, Value)> {
    let found = all(answer, "serverSideType", name).into_iter().filter(|n| n["initialData"]["_embedded"].is_boolean() || n["initialData"].is_object());
    found.filter_map(|n| Some((n["route"].as_str()?.to_string(), n["initialData"].clone()))).filter(|(at, _)| at.contains('?')).collect()
}

async fn search(mateu: &Mateu, name: &str, at: &str, state: &Value) -> Vec<String> {
    done();
    let answer =
        ask(mateu, "", json!({"route": at, "consumedRoute": at.split('?').next(), "serverSideType": name, "actionId": "search", "componentState": state}))
            .await;
    let did = done();
    assert!(answer.is_some() || did.is_empty());
    did
}

#[tokio::test]
async fn a_list_keeps_the_parent_its_page_gave_it_wherever_it_is() {
    let table = table("lists-in-tabs/page-kinds");
    let mateu = server();
    let mut walked = vec![];
    for kind in table["places"]["lists"].as_object().unwrap().keys() {
        let homeless = kind.ends_with("homeless");
        let name = match kind.as_str() {
            "crud" => "KindCrud",
            "listing" => "KindListing",
            "crud-homeless" => "HomelessCrud",
            _ => "HomelessListing",
        };
        for place in list(&table["places"]["names"]) {
            let place = place.as_str().unwrap();
            if place == "tree" || homeless && !["subresource", "section"].contains(&place) {
                continue;
            }
            walked.push(format!("{place}/{kind}"));
            let route = if place == "held" { format!("/held/{kind}/A") } else { format!("/places/{kind}/A") };
            let action = if ["dialog", "drawer", "returned"].contains(&place) { place } else { "" };
            let open = |state: Value| ask(&mateu, "", json!({"route": route, "consumedRoute": route, "actionId": action, "componentState": state}));
            let honest = islands(&open(json!({})).await.unwrap(), name);
            // The page has the list of its own field and the one of the section.
            assert_eq!(honest.len(), if ["subresource", "section"].contains(&place) { 2 } else { 1 }, "{place}/{kind}");
            for (at, state) in &honest {
                assert_eq!(search(&mateu, name, at, state).await, ["of A"], "{place}/{kind}");
                let mut unsealed = state.clone();
                unsealed.as_object_mut().unwrap().remove("_seal");
                let did = search(&mateu, name, at.split("&_seal=").next().unwrap(), &unsealed).await;
                assert!(did.is_empty(), "{place}/{kind}, with no seal: {did:?}");
            }
            let forged = open(json!({"parentId": "B", "section": {"parentId": "B"}, "section-parentId": "B", "rows": {"parentId": "B"}})).await.unwrap();
            for (at, state) in islands(&forged, name) {
                let did = search(&mateu, name, &at, &extended(&state, &json!({"parentId": "B"}))).await;
                assert!(did.iter().all(|d| d == "of A"), "{place}/{kind}, forged: {did:?}");
            }
        }
    }
    assert_eq!(walked.len(), 16, "{walked:?}");
}

#[tokio::test]
async fn a_wizard_and_a_list_with_an_address_of_its_own_are_no_exception() {
    let mateu = server();
    let at = |action: &'static str, state: Value| ask(&mateu, "", json!({"route": "/kinds/wizard", "actionId": action, "componentState": state}));
    let first = at("", json!({"parentId": "B"})).await.unwrap();
    let state = extended(&first["fragments"][0]["component"]["initialData"], &json!({"parentId": "B"}));
    let next = at("next", state).await.unwrap();
    let (route, state) = islands(&next, "KindCrud").pop().expect("the list is on the second step");
    assert_eq!(search(&mateu, "KindCrud", &route, &state).await, ["of A"]);
    // `own-list`
    assert_eq!(search(&mateu, "RoutedChildren", "/family/A/children", &json!({"parentId": "B"})).await, ["of A"]);
}

#[tokio::test]
async fn a_child_is_saved_under_the_parent_its_list_is_of() {
    let mateu = server();
    let page = ask(&mateu, "", json!({"route": "/places/crud/A"})).await.unwrap();
    let (island, own) = islands(&page, "KindCrud").remove(0);
    let (base, query) = island.split_once('?').unwrap();
    for (action, inner, id) in [("create", "/new", ""), ("save", "/c1/edit", "c1")] {
        let claimed = json!({"parentId": "B", "moveTo": "B", "id": id});
        for (route, name, state) in [
            (format!("{base}{inner}?{query}"), "KindCrud", extended(&own, &claimed)),
            (format!("/family/A/children{inner}"), "RoutedChildren", claimed.clone()),
        ] {
            done();
            let answer =
                ask(&mateu, "", json!({"route": route, "consumedRoute": "_empty", "serverSideType": name, "actionId": action, "componentState": state})).await;
            let did: Vec<_> = done().into_iter().filter(|d| d.starts_with("save")).collect();
            assert_eq!(did, ["save A/A/B"], "{action} at {route}: {}", brief(&answer));
        }
    }
}

#[tokio::test]
async fn a_page_of_another_shape_says_the_parent_too() {
    let table = table("lists-in-tabs/page-kinds");
    let mateu = server();
    for (kind, inner, at) in [
        ("editable-view", "", "/kinds/editable-view"),
        ("editable-view", "", "/kinds/editable-view/edit"),
        ("editable-view", "edit", "/kinds/editable-view"),
        ("collection-detail", "", "/kinds/collection-detail/A"),
        ("collection-detail", "", "/kinds/collection-detail/A?selected=r1"),
        ("section-path", "", "/kinds/section-path/A"),
    ] {
        assert_eq!(table["kinds"][kind]["answers"], "A");
        for state in [json!({}), json!({"parentId": "B", "section": {"parentId": "B"}, "section-parentId": "B", "rows": {"parentId": "B"}})] {
            let answer = ask(&mateu, "", json!({"route": at, "consumedRoute": at.split('?').next(), "actionId": inner, "componentState": state})).await;
            let found = islands(answer.as_ref().unwrap(), "KindCrud");
            assert_eq!(found.len(), 1, "{kind} at {at}: {}", brief(&answer));
            for (route, own) in found {
                assert_eq!(search(&mateu, "KindCrud", &route, &own).await, ["of A"], "{kind} at {at} with {state}");
                assert_eq!(search(&mateu, "KindCrud", &route, &extended(&own, &json!({"parentId": "B"}))).await, ["of A"], "{kind} at {at}");
            }
        }
    }
}

#[tokio::test]
async fn a_record_not_stored_yet_has_no_rows_and_asks_for_none() {
    let mateu = server();
    for (home, page, name) in [("/states/unsaved", "NewRecord", "KindCrud"), ("/states/unsaved-too", "NewRecordToo", "HomelessCrud")] {
        for state in [json!({}), json!({"id": "B", "parentId": "B"})] {
            done();
            let form = json!({"route": format!("{home}/new"), "consumedRoute": home, "serverSideType": page, "componentState": state});
            let (route, own) = islands(&ask(&mateu, "", form).await.unwrap(), name).remove(0);
            let (base, query) = route.split_once('?').unwrap();
            let send = |action: &str, inner: &str, markers: bool| {
                let route = if markers { format!("{base}{inner}?{query}") } else { format!("{base}{inner}") };
                let kept = if markers { own.clone() } else { json!({"_seal": own["_seal"]}) };
                let rq = json!({"route": route, "consumedRoute": base, "serverSideType": name, "actionId": action, "componentState": extended(&kept, &state)});
                let mateu = &mateu;
                async move { ask(mateu, "", rq).await }
            };
            let found = send("search", "", true).await.unwrap();
            assert_eq!(found["fragments"][0]["data"]["crud"]["page"]["content"], json!([]));
            assert_eq!(list(&send("", "", true).await.unwrap()["fragments"]).len(), 1);
            assert_eq!(send("new", "", true).await.unwrap()["messages"][0]["text"], "Save the record first");
            for (action, inner) in [("search", ""), ("save", ""), ("", "/c1"), ("", "/c1/edit"), ("save", "/c1")] {
                for markers in [true, false] {
                    let answer = send(action, inner, markers).await;
                    assert!(all(answer.as_ref().unwrap_or(&Value::Null), "id", "c1").is_empty(), "{action} {inner}: {}", brief(&answer));
                }
            }
            assert!(done().is_empty(), "{home} with {state}");
        }
    }
}
