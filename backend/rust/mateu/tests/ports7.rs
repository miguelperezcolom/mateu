//! What the bank and transfers cases found, on the Rust server (Java is the reference).

use mateu::listing::{Found, List, NoFilters, Query};
use mateu::prelude::*;
use mateu::{Mateu, RequestContext, wire};
use serde_json::{Value, json};
use std::sync::{Arc, Mutex};

#[derive(Choices, Clone, Debug, PartialEq)]
enum Vehicle {
    #[choice("SEDAN", label = "Sedan (3)")]
    Sedan,
    #[choice("VAN", label = "Hotel Marisol")]
    Van,
}

#[ui("/p7/names", validation(condition = "state.birth_date != ''", message = "Say when"))]
struct Names {
    #[field(hidden = "state.birth_date != ''")]
    birth_date: String,
    home_country: String,
    vehicle: Vehicle,
    extras: Vec<Vehicle>,
}
#[actions]
impl Names {
    #[button("Read")]
    fn read(&self) -> Message {
        Message::info(format!("{:?} {:?}", self.vehicle, self.extras))
    }
}
impl Default for Names {
    fn default() -> Self {
        Self { birth_date: String::new(), home_country: String::new(), vehicle: Vehicle::Sedan, extras: vec![Vehicle::Van] }
    }
}
impl Page for Names {
    fn options(&self, field: &str) -> Vec<wire::OptionDto> {
        if field == "home_country" { vec![wire::OptionDto::new().value("es").label("Spain")] } else { vec![] }
    }
}

#[model]
#[derive(Default, Clone)]
struct Row {
    id: String,
}

#[ui("/p7/rows", title = "Rows")]
#[derive(Default)]
struct Rows;
impl List for Rows {
    type Row = Row;
    type Filters = NoFilters;
    async fn search(&self, _: Query<NoFilters>) -> Result<Found<Row>, ActionError> {
        Ok(vec![Row { id: "1".into() }].into())
    }
}
#[actions]
impl Rows {
    #[toolbar("Flight delayed")]
    fn flight_delayed(&self) -> Message {
        Message::info("noted")
    }
}

fn walk<'a>(node: &'a Value, out: &mut Vec<&'a Value>) {
    match node {
        Value::Array(items) => items.iter().for_each(|i| walk(i, out)),
        Value::Object(members) => {
            out.push(node);
            members.values().for_each(|v| walk(v, out));
        }
        _ => {}
    }
}

fn all(answer: &Value) -> Vec<&Value> {
    let mut out = vec![];
    walk(answer, &mut out);
    out
}

fn field<'a>(answer: &'a Value, id: &str) -> &'a Value {
    all(answer).into_iter().find(|n| n["type"] == "FormField" && n["fieldId"] == id).unwrap_or_else(|| panic!("no field {id} in {answer}"))
}

fn server(log: &Arc<Mutex<Vec<String>>>) -> Mateu {
    let log = log.clone();
    let server = Mateu::new().page::<Names>().page::<Rows>().log(move |line| log.lock().unwrap().push(line.into()));
    server.translator(|text, _| (text == "Sedan (3)").then(|| "Turismo (3)".into())).build().unwrap()
}

async fn ask(server: &Mateu, body: Value) -> Value {
    server.answer(&body, &RequestContext::default()).await.unwrap_or_else(|refused| json!(refused.to_string()))
}

#[tokio::test]
async fn names_and_labels() {
    let log = Arc::default();
    let server = server(&log);
    let said: Vec<String> = log.lock().unwrap().iter().filter(|l| l.contains("state.birth_date")).cloned().collect();
    assert_eq!(said.len(), 1, "{said:?}");
    assert!(said[0].contains("write state.birthDate"), "{said:?}");

    // A query is no part of the route.
    let answer = ask(&server, json!({"route": "/p7/names?x=1", "consumedRoute": "", "actionId": "", "componentState": {}})).await;
    assert_eq!(field(&answer, "homeCountry")["options"][0]["value"], "es");
    let labels: Vec<_> = field(&answer, "vehicle")["options"].as_array().unwrap().iter().map(|o| (o["value"].clone(), o["label"].clone())).collect();
    assert_eq!(labels, [(json!("SEDAN"), json!("Turismo (3)")), (json!("VAN"), json!("Hotel Marisol"))]);
}

/// A choice whose wire value or text is not its variant's name comes back as the code assigned it.
#[tokio::test]
async fn choices_come_back_as_they_were_assigned() {
    let server = server(&Arc::default());
    let body = |action: &str, state: Value| json!({"route": "/p7/names", "consumedRoute": "/p7/names", "serverSideType": "Names", "actionId": action, "componentState": state});
    let opened = ask(&server, body("", json!({}))).await;
    let state = &opened["fragments"][0]["component"]["initialData"];
    assert_eq!((&state["vehicle"], &state["extras"]), (&json!("SEDAN"), &json!(["VAN"])), "{state}");
    let answer = ask(&server, body("read", json!({"birthDate": "x", "vehicle": "VAN", "extras": ["SEDAN", "VAN"]}))).await;
    assert_eq!(answer["messages"][0]["text"], "Van [Sedan, Van]", "{answer}");
}

#[tokio::test]
async fn a_listing_s_toolbar_is_drawn_and_runs() {
    let server = server(&Arc::default());
    let body = |action: &str| json!({"route": "/p7/rows", "consumedRoute": "/p7/rows", "serverSideType": "Rows", "actionId": action, "componentState": {}});
    let opened = ask(&server, body("")).await;
    assert!(all(&opened).iter().any(|n| n["actionId"] == "flightDelayed" && n["label"] == "Flight delayed"), "{opened}");
    assert_eq!(ask(&server, body("flightDelayed")).await["messages"][0]["text"], "noted");
}

/// Every component of the catalogue can be written in code: as one of `mateu`'s, or as its generated wire type.
#[test]
fn every_component_of_the_catalogue_can_be_written_in_code() {
    // What a definition file names but no screen builds as a component of its own, and what is written another way
    // (a screen inside another is `Component::view`, an app is `AppPage`,
    // a listing is `List`, the panels of a foldout are said on the foldout).
    let elsewhere = [
        "AppData",
        "AppState",
        "ButtonGroup",
        "ComponentRef",
        "ContentSlot",
        "Data",
        "EmbeddedView",
        "FutureComponent",
        "KPI",
        "Partial",
        "Slotted",
        "State",
        "AppShell",
        "Listing",
        "FoldoutPanel",
    ];
    let catalogue = include_str!("../../../python/mateu_ui/core/authoring/resources/uidl-catalog.json");
    let catalogue: Value = serde_json::from_str(catalogue).unwrap();
    let code = [include_str!("../src/wire/generated.rs"), include_str!("../src/component.rs")].concat();
    let missing: Vec<_> = catalogue["components"]
        .as_array()
        .unwrap()
        .iter()
        .filter_map(|c| c["type"].as_str())
        .filter(|name| !elsewhere.contains(name))
        .filter(|name| !code.contains(&format!("\"{name}\"")) && !code.contains(&format!(" {name}Dto")))
        .collect();
    assert!(missing.is_empty(), "{missing:?}");
}
