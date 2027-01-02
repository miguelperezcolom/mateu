//! A `MessageList` as a whole conversation, and an action that streams the view, then only its state, then the view.

use mateu::http::{Http, Request};
use mateu::prelude::*;
use serde_json::{Value, json};
use std::time::Duration;

#[model]
#[derive(Default, Clone)]
struct Said {
    mine: bool,
    text: String,
}

#[ui("/assistant")]
#[derive(Default, Clone)]
struct Assistant {
    said: Vec<Said>,
    answer: String,
    busy: bool,
}

impl Page for Assistant {
    fn component(&self) -> Option<Component> {
        let mut items: Vec<_> = self.said.iter().map(|s| MessageListItem::new(&s.text, if s.mine { "You" } else { "Assistant" }).mine(s.mine)).collect();
        if self.busy {
            items.push(MessageListItem::new("${state.answer}", "Assistant").writing(true));
        }
        Some(
            MessageList::new(items)
                .empty_text("Ask about a booking, a rate or a guest.")
                .input(MessageInput::new("send").placeholder("Ask the assistant").busy(self.busy))
                .into(),
        )
    }
}

#[actions]
impl Assistant {
    #[action(sse = true)]
    fn send(&mut self, call: &Call) -> Effect {
        let message = call.parameters.get("message").and_then(Value::as_str).unwrap_or_default();
        self.said.push(Said { mine: true, text: message.into() });
        self.answer.clear();
        self.busy = true;
        let mut view = self.clone();
        Effect::stream(|out| async move {
            out.view(&view).await; // the question, and the answer's place
            for piece in ["There are ", "three rooms ", "left."] {
                tokio::time::sleep(Duration::from_millis(5)).await;
                view.answer.push_str(piece);
                out.state(&view).await; // only the text: the page is not drawn again
            }
            view.said.push(Said { mine: false, text: view.answer.clone() });
            view.busy = false;
            out.view(&view).await;
            Ok(())
        })
    }
}

fn app() -> Mateu {
    Mateu::new().page::<Assistant>().build().unwrap()
}

fn rq(action: &str, state: Value) -> Value {
    json!({"route": "/assistant", "consumedRoute": "/assistant", "actionId": action, "serverSideType": "Assistant",
        "componentState": state, "parameters": {"message": "Any room?"}, "initiatorComponentId": "page"})
}

async fn run(state: Value) -> Vec<Value> {
    let answer = app().answer(&rq("send", state), &RequestContext::default()).await.unwrap();
    answer["fragments"].as_array().unwrap().clone()
}

fn actions_of(fragments: &[Value]) -> Vec<&str> {
    fragments.iter().map(|f| f["action"].as_str().unwrap()).collect()
}

#[tokio::test]
async fn the_view_then_only_the_state_then_the_view() {
    let fragments = run(json!({})).await;
    assert_eq!(actions_of(&fragments), ["Replace", "ReplaceKeepData", "ReplaceKeepData", "ReplaceKeepData", "Replace"]);
    assert!(fragments[1..4].iter().all(|f| f.get("component").is_none_or(Value::is_null)));
    let answers: Vec<_> = fragments[1..4].iter().map(|f| f["state"]["answer"].as_str().unwrap()).collect();
    assert_eq!(answers, ["There are ", "There are three rooms ", "There are three rooms left."]);
    assert_eq!(fragments[0]["state"]["busy"], true);
    assert!(fragments[0]["component"].to_string().contains("${state.answer}"));
    assert_eq!(fragments[4]["state"]["said"][1]["text"], "There are three rooms left.");
}

#[tokio::test]
async fn what_was_said_is_kept_for_the_next_message() {
    let first = run(json!({})).await[4]["state"].clone();
    let again = run(first).await;
    let said: Vec<_> = again[4]["state"]["said"].as_array().unwrap().iter().map(|s| s["text"].as_str().unwrap()).collect();
    assert_eq!(said, ["Any room?", "There are three rooms left.", "Any room?", "There are three rooms left."]);
}

#[tokio::test]
async fn over_sse_each_answer_is_an_event_and_the_view_advertises_it() {
    let request = Request {
        method: "POST".into(),
        path: "/mateu/v3/sse/assistant".into(),
        headers: vec![("content-type".into(), "application/json".into())],
        body: rq("send", json!({})).to_string().into_bytes(),
        ..Default::default()
    };
    let response = Http::new(app()).answer(request).await;
    let body = String::from_utf8(response.body).unwrap();
    assert_eq!(body.matches("data: ").count(), 5, "{body}");
    let view = app().answer(&rq("", json!({})), &RequestContext::default()).await.unwrap();
    let actions = view["fragments"][0]["component"]["actions"].as_array().unwrap();
    assert!(actions.iter().any(|a| a["id"] == "send" && a["sse"] == true));
}

#[test]
fn a_definition_says_it_too() {
    let list: Component = MessageList::new(vec![wire::MessageListItemDto::new().text("Hi")]).into();
    assert_eq!(list.wire_type(), "MessageList");
}
