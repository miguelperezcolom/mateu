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
        ["Home", "Contact"]
    );
}

#[tokio::test]
async fn the_pages_open() {
    for (route, title) in [("/home", "My app"), ("/contact", "Contact")] {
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
