//! The Rust examples of the Explorer are shown next to the Java ones: each file compiles, and every page it
//! declares answers without an error. The checks they bring of their own run too. `build.rs` lists them.

// They are written to be read in the Explorer: a field the screen shows is not read by any Rust code.
#![allow(dead_code, unused_imports, clippy::all)]

#[cfg(test)]
use mateu::{Mateu, MateuBuilder, RequestContext};
#[cfg(test)]
use serde_json::{Value, json};

/// The file, its application and the routes it declares.
#[cfg(test)]
type Example = (&'static str, fn() -> MateuBuilder, &'static [&'static str]);

include!(concat!(env!("OUT_DIR"), "/examples.rs"));

#[cfg(test)]
async fn ask(mateu: &Mateu, body: &Value) -> Result<Value, String> {
    let context = RequestContext { correlation_id: "test".into(), ..RequestContext::default() };
    let answer = mateu.answer(body, &context).await.map_err(|refused| refused.to_string())?;
    let errors: Vec<_> = answer["messages"].as_array().into_iter().flatten().filter(|m| m["variant"] == "error").collect();
    if !errors.is_empty() {
        return Err(format!("{errors:?}"));
    }
    let text = answer.to_string();
    let wrong = ["Page not found", "Route not found", "Unknown metadata type", "Something went wrong"];
    wrong.iter().find(|w| text.contains(**w)).map_or(Ok(answer), |w| Err(format!("shows '{w}'")))
}

/// The first node of the answer that `wanted` accepts.
#[cfg(test)]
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

#[cfg(test)]
async fn open(mateu: &Mateu, route: &str) -> Result<(), String> {
    let answer = ask(mateu, &json!({"route": route, "consumedRoute": ""})).await?;
    let component = &answer["fragments"][0]["component"];
    if !component.is_object() {
        return Err(format!("drew nothing: {answer}"));
    }
    // a listing is drawn empty and asks for its rows: ask as the renderer does
    if find(component, &|n| n["type"] == "Crud").is_some() {
        let its = find(component, &|n| n["serverSideType"].is_string()).ok_or("no server side type")?;
        let state = json!({"page": 0, "size": 10, "sort": [], "searchText": ""});
        let search = json!({"route": route, "serverSideType": its["serverSideType"], "actionId": "search", "componentState": state});
        ask(mateu, &search).await?;
    }
    Ok(())
}

#[tokio::test]
async fn every_page_of_every_example_answers() {
    let mut wrong = vec![];
    for (file, app, routes) in PAGES {
        let mateu = match app().secret("a test").build() {
            Ok(mateu) => mateu,
            Err(why) => {
                wrong.push(format!("{file}: {why}"));
                continue;
            }
        };
        for route in *routes {
            // any path parameter, filled with 1 (a date with one)
            let route = route
                .split('/')
                .map(|s| match s {
                    ":date" => "2026-12-24",
                    s if s.starts_with(':') => "1",
                    s => s,
                })
                .collect::<Vec<_>>()
                .join("/");
            if let Err(why) = open(&mateu, &route).await {
                wrong.push(format!("{file} {route}: {why}"));
            }
        }
    }
    assert!(wrong.is_empty(), "{} of {}\n{}", wrong.len(), PAGES.len(), wrong.join("\n"));
}
