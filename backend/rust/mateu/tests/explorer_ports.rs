//! The Rust examples of the Explorer (demo/demo-explorer/src/main/ports) are shown next to the Java
//! ones: each file compiles, and every page it declares answers without an error. Rust cannot find
//! modules by itself: a new file is listed here, and one that is not fails `every_port_is_listed`.

use mateu::{Mateu, RequestContext};
use serde_json::{Value, json};
use std::path::{Path, PathBuf};

#[path = "../../../../demo/demo-explorer/src/main/ports/components/listing/artworks.rs"]
mod artworks;
#[path = "../../../../demo/demo-explorer/src/main/ports/components/form/booking_page.rs"]
mod booking_page;
#[path = "../../../../demo/demo-explorer/src/main/ports/components/kanban/conservation_board.rs"]
mod conservation_board;
#[path = "../../../../demo/demo-explorer/src/main/ports/components/button/declared_buttons.rs"]
mod declared_buttons;

/// Each listed file and the pages it declares.
fn ports() -> Vec<(&'static str, &'static str, Mateu)> {
    let of = |builder: mateu::MateuBuilder| builder.secret("a test").log(|line| eprintln!("{line}")).build().unwrap();
    vec![
        (
            "components/button/declared_buttons.rs",
            include_str!("../../../../demo/demo-explorer/src/main/ports/components/button/declared_buttons.rs"),
            of(Mateu::new().page::<declared_buttons::DeclaredButtons>()),
        ),
        (
            "components/form/booking_page.rs",
            include_str!("../../../../demo/demo-explorer/src/main/ports/components/form/booking_page.rs"),
            of(Mateu::new().page::<booking_page::BookingPage>()),
        ),
        (
            "components/kanban/conservation_board.rs",
            include_str!("../../../../demo/demo-explorer/src/main/ports/components/kanban/conservation_board.rs"),
            of(Mateu::new().page::<conservation_board::ConservationBoard>()),
        ),
        (
            "components/listing/artworks.rs",
            include_str!("../../../../demo/demo-explorer/src/main/ports/components/listing/artworks.rs"),
            of(Mateu::new().page::<artworks::Artworks>()),
        ),
    ]
}

fn rust_files(folder: &Path, found: &mut Vec<PathBuf>) {
    for entry in std::fs::read_dir(folder).unwrap() {
        let path = entry.unwrap().path();
        if path.is_dir() {
            rust_files(&path, found);
        } else if path.extension().is_some_and(|e| e == "rs") {
            found.push(path);
        }
    }
}

#[test]
fn every_port_is_listed() {
    let root = Path::new(env!("CARGO_MANIFEST_DIR")).join("../../../demo/demo-explorer/src/main/ports");
    let mut found = Vec::new();
    rust_files(&root, &mut found);
    let listed: Vec<_> = ports().into_iter().map(|(file, ..)| root.join(file)).collect();
    let missing: Vec<_> = found.iter().filter(|f| !listed.contains(f)).collect();
    assert!(missing.is_empty(), "add these Explorer ports to tests/explorer_ports.rs: {missing:?}");
}

/// The routes written in the file's `#[ui("…")]` attributes, any path parameter filled with 1.
fn routes(source: &str) -> Vec<String> {
    let declared = source.split("#[ui(\"").skip(1).filter_map(|rest| rest.split('"').next());
    declared.map(|route| route.split('/').map(|s| if s.starts_with(':') { "1" } else { s }).collect::<Vec<_>>().join("/")).collect()
}

async fn ask(mateu: &Mateu, body: &Value, route: &str) -> Value {
    let context = RequestContext { correlation_id: "test".into(), ..RequestContext::default() };
    let answer = mateu.answer(body, &context).await.unwrap_or_else(|refused| panic!("{route}: {refused}"));
    let text = answer.to_string();
    let errors = answer["messages"].as_array().into_iter().flatten().filter(|m| m["variant"] == "error").collect::<Vec<_>>();
    assert!(errors.is_empty(), "{route}: {errors:?}");
    for error in ["Page not found", "Route not found", "Unknown metadata type", "Something went wrong"] {
        assert!(!text.contains(error), "{route} shows '{error}': {text}");
    }
    answer
}

/// The first node of the answer that `wanted` accepts.
fn find<'a>(node: &'a Value, wanted: &dyn Fn(&Value) -> bool) -> Option<&'a Value> {
    if wanted(node) {
        return Some(node);
    }
    match node {
        Value::Array(items) => items.iter().find_map(|item| find(item, wanted)),
        Value::Object(members) => members.values().find_map(|member| find(member, wanted)),
        _ => None,
    }
}

#[tokio::test]
async fn every_page_of_every_port_answers() {
    for (file, source, mateu) in ports() {
        let routes = routes(source);
        assert!(!routes.is_empty(), "{file} declares no page");
        for route in routes {
            let answer = ask(&mateu, &json!({"route": route, "consumedRoute": ""}), &route).await;
            let component = &answer["fragments"][0]["component"];
            assert!(component.is_object(), "{route} drew nothing: {answer}");
            // a listing is drawn empty and asks for its rows: ask as the renderer does
            if find(component, &|n| n["type"] == "Crud").is_some() {
                let server_side = find(component, &|n| n["serverSideType"].is_string()).unwrap();
                let state = json!({"page": 0, "size": 10, "sort": [], "searchText": ""});
                let search = json!({"route": route, "serverSideType": server_side["serverSideType"], "actionId": "search", "componentState": state});
                ask(&mateu, &search, &route).await;
            }
        }
    }
}
