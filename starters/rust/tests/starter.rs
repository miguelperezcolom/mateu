//! The screens, asked for as a renderer does.

use mateu::RequestContext;
use serde_json::{Value, json};

async fn ask(body: Value) -> Value {
    let app = mateu_starter_rust::app().expect("the screens are sound");
    app.answer(&body, &RequestContext::default())
        .await
        .expect("nothing is refused")
}

#[tokio::test]
async fn the_shell_lists_its_menu() {
    let answer = ask(json!({"route": "", "consumedRoute": "_empty"})).await;
    let menu = answer["fragments"][0]["component"]["metadata"]["menu"]
        .as_array()
        .unwrap();
    assert_eq!(
        menu.iter()
            .map(|m| m["label"].as_str().unwrap())
            .collect::<Vec<_>>(),
        ["Home", "Products", "Contact"]
    );
}

#[tokio::test]
async fn the_pages_open() {
    for (route, title) in [
        ("/home", "My app"),
        ("/products", "Products"),
        ("/contact", "Contact"),
    ] {
        let answer = ask(json!({"route": route})).await;
        assert_eq!(answer["commands"][0]["data"], title);
    }
}

#[tokio::test]
async fn the_form_is_checked_before_it_is_sent() {
    let send = |name: &str| {
        let state = json!({"name": name, "email": "ada@example.com", "topic": "INVOICE", "message": "Hello"});
        ask(json!({"serverSideType": "Contact", "actionId": "send", "componentState": state}))
    };
    assert_eq!(send("").await["messages"][0]["variant"], "error");
    assert_eq!(
        send("Ada").await["messages"][0]["text"],
        "Thank you, Ada: we will write to ada@example.com"
    );
}

/// The names in the list, for what is in the search box.
async fn products(text: &str) -> Vec<String> {
    let state = json!({"searchText": text});
    let answer =
        ask(json!({"route": "/products", "actionId": "search", "componentState": state})).await;
    let rows = &answer["fragments"][0]["data"]["crud"]["page"]["content"];
    let name = |row: &Value| row["name"].as_str().unwrap().to_string();
    rows.as_array().unwrap().iter().map(name).collect()
}

#[tokio::test]
async fn a_product_is_created_edited_found_and_deleted() {
    let at = |route: &str, action: &str, state: Value| {
        ask(json!({"route": route, "actionId": action, "componentState": state}))
    };
    let missing = at("/products/new", "create", json!({"price": 5})).await;
    assert_eq!(missing["messages"][0]["variant"], "error");

    at(
        "/products/new",
        "create",
        json!({"name": "Footrest", "price": 25.5}),
    )
    .await;
    assert_eq!(products("footrest").await, ["Footrest"]);

    let edited = json!({"name": "Wide footrest", "price": 30, "available": true});
    at("/products/4/edit", "save", edited).await;
    assert_eq!(products("footrest").await, ["Wide footrest"]);
    assert_eq!(products("").await.len(), 4);

    at(
        "/products",
        "delete",
        json!({"crud_selected_items": [{"id": "4"}]}),
    )
    .await;
    assert!(products("footrest").await.is_empty());
    assert_eq!(products("").await.len(), 3);
}
