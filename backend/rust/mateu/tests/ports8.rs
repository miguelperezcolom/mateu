//! Ports 8: a message that names the wrong fields, and a planning board and its blocks written in code.

use mateu::prelude::*;
use mateu::{Mateu, RequestContext};
use serde_json::{Value, json};

#[ui("/refused", title = "Refused")]
#[derive(Default)]
struct Refused {}

#[actions]
impl Refused {
    #[action]
    fn one(&self) -> Message {
        Message::invalid_fields([("email", "Already used")]).with_field_error("code", "Unknown code")
    }
    #[action]
    fn own(&self) -> Message {
        Message::error("The supplier refused it").with_field_error("code", "Unknown")
    }
    #[action]
    fn none(&self) -> Message {
        Message::error("no")
    }
}

async fn message(action: &str) -> Value {
    let mateu = Mateu::new().page::<Refused>().log(|_| {}).build().unwrap();
    let body = json!({"route": "/refused", "actionId": action});
    mateu.answer(&body, &RequestContext::default()).await.unwrap()["messages"][0].clone()
}

#[tokio::test]
async fn a_message_names_the_fields_that_are_wrong_in_order() {
    let two = message("one").await;
    assert_eq!(two["text"], "Already used\nUnknown code");
    assert_eq!(two["variant"], "error");
    assert_eq!(two["fieldErrors"].as_object().unwrap().keys().collect::<Vec<_>>(), ["email", "code"]);
}

#[tokio::test]
async fn a_text_of_ones_own_stays_and_a_message_without_field_errors_says_none() {
    assert_eq!(message("own").await["text"], "The supplier refused it");
    assert!(message("none").await.get("fieldErrors").is_none());
}
