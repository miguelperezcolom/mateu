//! The Rust half of the shared corpus (`conformance/cases`): the same screens as the other backends', and the same
//! answers. `CONFORMANCE_DUMP=<dir>` writes what a failing case answers beside what it should; an argument runs the
//! cases whose name has it.

#![recursion_limit = "256"]

mod fixtures;
mod normalise;

use mateu::{Mateu, RequestContext};
use normalise::normalise;
use serde_json::{Map, Value, json};
use std::path::{Path, PathBuf};
use std::process::ExitCode;

type Json = Map<String, Value>;

/// Cases where Java goes through a mediator the other backends do not have: its protocol is left out.
const MEDIATED: &[&str] = &[
    "wizard-rules",
    "wizard-rules-next",
    "wizard-rules-veto",
    "wizard-step-button",
    "wizard-toolbar-run",
    "record-page-banner-buttons",
    "split-listing",
    "wizard-labels",
    "crud-generated-new",
    "crud-generated-edit",
    "crud-hidden-in",
    "crud-hidden-in-edit",
    "crud-hidden-in-new",
    "crud-hidden-constraints-edit",
    "crud-hidden-constraints-new",
    "crud",
    "crud-grouped",
    "listing-navigable",
    "listing-navigable-header",
    "listing-own-actions",
    "wizard-completed",
    "wizard",
    "wizard-step-2",
    "wizard-accordion",
    "wizard-accumulative",
    "crud-new",
    "crud-edit",
    "crud-view",
    "editable-view",
    "editable-view-edit",
    "view-toolbar-button",
    "bulk-actions",
    "crud-nested-form",
    "routed-tabs-crud-new",
    "routed-tabs-crud-listing",
    "subresource-listing",
    "record-edit-in-place",
    "foldout-detail",
];
const MEDIATED_FORMS: &[&str] = &[
    "record-page-banner-buttons",
    "split-listing",
    "crud-generated-new",
    "crud-generated-edit",
    "crud-hidden-in-edit",
    "crud-hidden-in-new",
    "crud-hidden-constraints-edit",
    "crud-hidden-constraints-new",
    "crud-new",
    "crud-edit",
    "crud-view",
    "editable-view",
    "editable-view-edit",
    "view-toolbar-button",
    "crud-nested-form",
    "routed-tabs-crud-new",
    "routed-tabs-crud-listing",
    "subresource-listing",
    "record-edit-in-place",
    "foldout-detail",
];
const FORM_STATE_PINNED: &[&str] = &["routed-tabs-crud-new", "crud-generated-new", "crud-generated-edit"];
const ACTIONS_UNPINNED: &[&str] = &["collection-detail", "collection-detail-tree", "collection-detail-tree-view"];

fn corpus() -> PathBuf {
    Path::new(env!("CARGO_MANIFEST_DIR")).join("../../../conformance/cases")
}

fn cases() -> Vec<String> {
    let entries = std::fs::read_dir(corpus()).expect("the corpus is in the repository").flatten();
    let mut out: Vec<_> = entries.filter(|e| e.path().is_dir()).map(|e| e.file_name().to_string_lossy().into_owned()).collect();
    out.sort();
    out
}

fn read(path: &Path) -> Option<Value> {
    Some(serde_json::from_str(&std::fs::read_to_string(path).ok()?).unwrap_or_else(|e| panic!("{}: {e}", path.display())))
}

fn components(answer: &mut Value) -> impl Iterator<Item = &mut Json> {
    answer["fragments"].as_array_mut().into_iter().flatten().filter_map(|f| f.get_mut("component")?.as_object_mut())
}

fn without_private(state: Option<&mut Value>) {
    if let Some(state) = state.and_then(Value::as_object_mut) {
        state.retain(|k, _| !k.starts_with('_'));
    }
}

fn without_mediator(answer: &mut Value, keeps_state: bool) {
    for fragment in answer["fragments"].as_array_mut().into_iter().flatten().filter_map(Value::as_object_mut) {
        if keeps_state {
            without_private(fragment.get_mut("state"));
        } else {
            fragment.remove("state");
        }
        let Some(component) = fragment.get_mut("component").and_then(Value::as_object_mut) else { continue };
        if keeps_state {
            without_private(component.get_mut("initialData"));
        } else {
            component.remove("initialData");
        }
        let actions = component.remove("actions").and_then(|a| a.as_array().cloned()).unwrap_or_default();
        let nested: Vec<_> = actions.into_iter().filter(|a| a["id"].as_str().is_some_and(|id| id.starts_with("nested-form-action-"))).collect();
        if !nested.is_empty() {
            component.insert("actions".into(), nested.into());
        }
        if let Some(Value::Array(triggers)) = component.get_mut("triggers") {
            triggers.retain(|t| !t["eventName"].as_str().is_some_and(|e| e.starts_with("mateu-crud:")));
        }
    }
}

/// What the generated types make of an answer: a member they lose is one the wire does not have.
fn through_the_types(answer: &Value) -> Result<Value, String> {
    let typed: mateu::wire::UIIncrementDto = serde_json::from_value(answer.clone()).map_err(|e| e.to_string())?;
    serde_json::to_value(typed).map_err(|e| e.to_string())
}

/// A key figure says its type on the wire, and the schema has none for it.
fn without_kpi_types(value: &mut Value) {
    match value {
        Value::Array(items) => items.iter_mut().for_each(without_kpi_types),
        Value::Object(members) => {
            if members.get("type").is_some_and(|t| t == "KPIDto") {
                members.remove("type");
            }
            members.values_mut().for_each(without_kpi_types);
        }
        _ => {}
    }
}

async fn actual(mateu: &Mateu, case: &str, page: &str) -> Result<Value, String> {
    let request = read(&corpus().join(case).join("request.json"));
    let body = match &request {
        None => json!({"serverSideType": page}),
        Some(request) => {
            let mut body = request.as_object().cloned().unwrap_or_default();
            if !page.is_empty() {
                body.entry("serverSideType").or_insert(page.into());
            }
            body.into()
        }
    };
    let context = RequestContext { correlation_id: "abc123".into(), ..RequestContext::default() };
    let action = body["actionId"].as_str().unwrap_or_default().to_string();
    let body = fixtures::routed::sealed(mateu, body).await;
    let answer = mateu.answer(&body, &context).await.unwrap_or_else(|refused| mateu.error(refused.into(), &action, "abc123"));
    let (mut said, mut typed) = (answer.clone(), through_the_types(&answer)?);
    without_kpi_types(&mut said);
    without_kpi_types(&mut typed);
    let (said, typed) = (normalise(&said), normalise(&typed));
    if let Some(at) = normalise::difference(&said, &typed, "$") {
        return Err(format!("the wire's types lose something: {at}"));
    }
    let mut out = normalise(&answer);
    if ACTIONS_UNPINNED.contains(&case) {
        components(&mut out).for_each(|c| drop(c.remove("actions")));
    }
    if MEDIATED_FORMS.contains(&case) && request.is_some() {
        components(&mut out).for_each(|c| drop(c.remove("route")));
    }
    if MEDIATED.contains(&case) {
        without_mediator(&mut out, FORM_STATE_PINNED.contains(&case) && request.is_some());
    }
    Ok(normalise(&out))
}

fn dump(case: &str, actual: &Value, expected: &Value) {
    let Some(folder) = std::env::var_os("CONFORMANCE_DUMP").map(PathBuf::from) else { return };
    std::fs::create_dir_all(&folder).expect("the folder of the dump");
    for (kind, value) in [("actual", actual), ("expected", expected)] {
        std::fs::write(folder.join(format!("{case}.{kind}.json")), format!("{value:#}\n")).expect("the dump");
    }
}

async fn check(mateu: &Mateu, case: &str) -> Result<(), String> {
    let own = fixtures::definitions::server_of(case);
    // What is written in YAML has no type: its route is all that names it.
    let page = if own.is_some() { "" } else { fixtures::page_of(case).ok_or("no fixture")? };
    let expected = normalise(&read(&corpus().join(case).join("expected.json")).ok_or("no expected.json")?);
    let actual = actual(own.as_ref().unwrap_or(mateu), case, page).await?;
    match normalise::difference(&actual, &expected, "$") {
        None => Ok(()),
        Some(at) => {
            dump(case, &actual, &expected);
            Err(at)
        }
    }
}

#[tokio::main(flavor = "current_thread")]
async fn main() -> ExitCode {
    let filters: Vec<_> = std::env::args().skip(1).filter(|a| !a.starts_with('-')).collect();
    let all = cases();
    let mut failed = vec![];
    let known_gaps = fixtures::KNOWN_GAPS;
    for name in known_gaps.iter().chain(fixtures::PENDING) {
        if !all.iter().any(|c| c == name) {
            failed.push(format!("{name}: listed as a gap, and there is no such case"));
        }
    }
    let mateu = fixtures::pages(Mateu::new()).log(|_| {}).build().expect("the fixtures are sound");
    let (mut passed, mut gaps, mut pending) = (0, 0, 0);
    for case in all.iter().filter(|c| filters.is_empty() || filters.iter().any(|f| c.contains(f))) {
        let name = case.as_str();
        if fixtures::PENDING.contains(&name) {
            pending += 1;
            println!("test {name} ... ignored, pending in every backend");
            continue;
        }
        match (check(&mateu, name).await, known_gaps.contains(&name)) {
            (Ok(()), false) => {
                passed += 1;
                println!("test {name} ... ok");
            }
            (Err(_), true) => {
                gaps += 1;
                println!("test {name} ... ignored, a known gap");
            }
            (Ok(()), true) => {
                println!("test {name} ... FAILED");
                failed.push(format!("{name}: passes now, take it out of KNOWN_GAPS"));
            }
            (Err(why), false) => {
                println!("test {name} ... FAILED");
                failed.push(format!("{name}: {why}"));
            }
        }
    }
    println!("\nconformance: {passed} passed, {} failed, {gaps} known gaps, {pending} pending", failed.len());
    failed.iter().for_each(|f| println!("  {f}"));
    if failed.is_empty() { ExitCode::SUCCESS } else { ExitCode::FAILURE }
}
