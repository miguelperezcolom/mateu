//! What a list lets its user do with its rows besides opening them.

use mateu::prelude::*;
use mateu::{BuildError, Forbidden};
use serde_json::{Value, json};

#[model]
#[derive(Default, Clone)]
struct Charge {
    id: String,
    concept: String,
}

fn charges() -> Vec<Charge> {
    ["Minibar", "Laundry"].iter().enumerate().map(|(n, concept)| Charge { id: format!("c{}", n + 1), concept: concept.to_string() }).collect()
}

macro_rules! crud {
    ($(#[$look:meta])* $name:ident) => {
        $(#[$look])*
        #[derive(Default)]
        struct $name;
        impl Crud for $name {
            type Row = Charge;
            async fn fetch(&self, _: &str) -> Result<Vec<Charge>, ActionError> {
                Ok(charges())
            }
            async fn get(&self, id: &str) -> Result<Option<Charge>, ActionError> {
                Ok(charges().into_iter().find(|c| c.id == id))
            }
            async fn save(&self, _: Charge) -> Result<(), ActionError> {
                Ok(())
            }
            async fn delete(&self, _: &str) -> Result<(), ActionError> {
                Ok(())
            }
        }
    };
}
macro_rules! listing {
    ($(#[$look:meta])* $name:ident) => {
        $(#[$look])*
        #[derive(Default)]
        struct $name;
        impl List for $name {
            type Row = Charge;
            type Filters = NoFilters;
            async fn search(&self, _: Query<NoFilters>) -> Result<Found<Charge>, ActionError> {
                Ok(charges().into())
            }
        }
    };
}

async fn ask(app: &Mateu, page: &str, action: &str, rest: Value) -> Result<Value, Forbidden> {
    let mut body = json!({"route": format!("/{}", page.to_lowercase()), "serverSideType": page, "actionId": action});
    body.as_object_mut().unwrap().extend(rest.as_object().cloned().unwrap());
    app.answer(&body, &RequestContext::default()).await
}
/// The first object with a `type` like this one.
fn find<'v>(value: &'v Value, kind: &str) -> Option<&'v Value> {
    match value {
        Value::Object(members) if members.get("type").is_some_and(|t| t == kind) => Some(value),
        Value::Object(members) => members.values().find_map(|v| find(v, kind)),
        Value::Array(all) => all.iter().find_map(|v| find(v, kind)),
        _ => None,
    }
}
fn refused(app: mateu::MateuBuilder) -> String {
    app.log(|_| {}).build().map(|_| ()).map_err(|BuildError(why)| why).unwrap_err()
}

crud!(
    #[ui("/charges", drag_rows = "charge")]
    Charges
);
listing!(
    #[ui("/pending", drag_rows = "charge")]
    Pending
);
listing!(
    #[ui("/unnamed", drag_rows = " ")]
    Unnamed
);

#[ui("/windows")]
#[derive(Default)]
struct Windows;
impl Page for Windows {
    fn component(&self) -> Option<Component> {
        let zone = DropZone::new("charge", "moveTo").title("Window 2").parameters(json!({"window": 2})).content(parts![Text::new("empty")]);
        Some(VerticalLayout::new(parts![zone, DropZone::new("charge", "moveTo")]).into())
    }
}
#[actions]
impl Windows {
    #[action]
    fn move_to(&self, Parameters(said): Parameters) -> Message {
        Message::new(format!("{}:{}", said["window"], said["_draggedIds"]))
    }
}
#[ui("/adrift", drag_rows = "charge")]
#[derive(Default)]
struct Adrift {}

#[tokio::test]
async fn rows_are_dragged_to_a_place_that_takes_them() {
    let app = Mateu::new().page::<Charges>().page::<Pending>().page::<Windows>().log(|_| {}).build().unwrap();
    for page in ["Charges", "Pending"] {
        let drawn = ask(&app, page, "", json!({})).await.unwrap();
        let crud = find(&drawn, "Crud").unwrap();
        assert_eq!((&crud["dragType"], &crud["rowsSelectionEnabled"]), (&json!("charge"), &json!(true)), "{page}");
    }
    let drawn = ask(&app, "Windows", "", json!({})).await.unwrap();
    let zone = json!({"type": "DropZone", "accept": "charge", "actionId": "moveTo", "title": "Window 2", "parameters": {"window": 2}});
    assert_eq!(find(&drawn, "DropZone").unwrap(), &zone);
    assert!(drawn.to_string().contains("\"text\":\"empty\"") && drawn.to_string().contains("\"parameters\":{}"));
    let dropped = ask(&app, "Windows", "moveTo", json!({"parameters": {"window": 2, "_draggedIds": ["c1", "c2"], "_dragType": "charge"}})).await.unwrap();
    assert_eq!(dropped["messages"][0]["text"], "2:[\"c1\",\"c2\"]");
}

#[test]
fn a_drag_needs_rows_and_a_type() {
    assert!(refused(Mateu::new().page::<Adrift>()).contains("drag_rows is of a list"));
    assert!(refused(Mateu::new().page::<Unnamed>()).contains("needs the type"));
}

#[model]
#[derive(Default)]
struct Item {
    id: String,
    #[field(group_by)]
    zone: String,
    #[field(link_to("zones/${state.zone}", title = "Zone"))]
    name: String,
}
impl Page for Item {
    fn link_of(&self, field: &str) -> Option<mateu::meta::LinkTo> {
        (field == "zone").then(|| mateu::meta::LinkTo { href: "items/1".into(), ..Default::default() })
    }
}
fn item(zone: &str) -> Item {
    Item { id: "1".into(), zone: zone.into(), name: "a".into() }
}

#[ui("/items", split_crud)]
#[derive(Default)]
struct Items;
impl Crud for Items {
    type Row = Item;
    async fn fetch(&self, _: &str) -> Result<Vec<Item>, ActionError> {
        Ok(vec![item("north")])
    }
    async fn get(&self, _: &str) -> Result<Option<Item>, ActionError> {
        Ok(Some(item("north")))
    }
    async fn save(&self, _: Item) -> Result<(), ActionError> {
        Ok(())
    }
    async fn delete(&self, _: &str) -> Result<(), ActionError> {
        Ok(())
    }
}

#[ui("/zones")]
#[derive(Default)]
struct Zones;
impl List for Zones {
    type Row = Item;
    type Filters = NoFilters;
    async fn search(&self, _: Query<NoFilters>) -> Result<Found<Item>, ActionError> {
        Ok(vec![item("north"), item("south")].into())
    }
}
impl Page for Zones {
    fn hides_on_group(&self, action: &str, group: &str) -> bool {
        action == "close" && group == "south"
    }
}
#[actions]
impl Zones {
    #[group_action("Close")]
    fn close(&self, Parameters(said): Parameters) -> Message {
        Message::new(format!("closed {}", said["_groupValue"]))
    }
    #[group_action("Purge")]
    #[eyes_only(roles = ["boss"])]
    fn purge(&self) {}
}

#[tokio::test]
async fn a_crud_with_its_form_beside_it() {
    let app = Mateu::new().page::<Items>().log(|_| {}).build().unwrap();
    let opened = ask(&app, "Items", "new", json!({})).await.unwrap();
    assert_eq!(find(&opened, "Drawer").unwrap()["modeless"], true);
    let text = opened.to_string();
    assert!(!text.contains(r#""actionId":"cancel-new""#) && text.contains(r#""actionId":"create""#));
    assert!(text.contains(r#""link":{"href":"zones/${state.zone}","icon":"","title":"Zone","target":""}"#), "{text}");
    assert!(text.contains(r#""link":{"href":"items/1","icon":"","title":"","target":""}"#));
    let seen = ask(&app, "Items", "", json!({"route": "/items/1"})).await.unwrap();
    assert!(!seen.to_string().contains("Back to list"));
    let changed = ask(&app, "Items", "view", json!({"parameters": {"id": "1"}})).await.unwrap().to_string();
    assert!(changed.contains(r#""actionId":"cancel-edit""#));
}

#[tokio::test]
async fn a_group_has_buttons_and_only_those_for_it() {
    let app = Mateu::new().page::<Zones>().log(|_| {}).build().unwrap();
    let drawn = ask(&app, "Zones", "", json!({})).await.unwrap();
    assert_eq!(find(&drawn, "Crud").unwrap()["groupActions"], json!([{"type": "Button", "label": "Close", "actionId": "close"}]));
    let found = ask(&app, "Zones", "search", json!({})).await.unwrap();
    let groups = json!([{"value": "north", "count": 1}, {"value": "south", "count": 1, "hiddenActions": ["close"]}]);
    assert_eq!(found["fragments"][0]["data"]["crud"]["groups"], groups);
    let on = |action: &'static str, group: &'static str| ask(&app, "Zones", action, json!({"parameters": {"_groupValue": group}}));
    assert_eq!(on("action-on-row-close", "north").await.unwrap()["messages"][0]["text"], "closed \"north\"");
    for (action, group) in [("action-on-row-close", "south"), ("action-on-row-purge", "north"), ("close", "north")] {
        assert!(on(action, group).await.is_err(), "{action} {group}");
    }
}

listing!(
    #[ui("/split", split_crud)]
    Split
);

#[test]
fn a_split_is_of_a_crud() {
    assert!(refused(Mateu::new().page::<Split>()).contains("split_crud is of a Crud or a Navigable list"));
}
