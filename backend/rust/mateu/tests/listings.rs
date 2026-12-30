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
