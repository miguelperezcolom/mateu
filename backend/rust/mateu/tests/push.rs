//! The phones of a user: their tokens, and what is sent to them.

use mateu::definitions::{Fetch, Fetched};
use mateu::prelude::*;
use mateu::push::{ExpoPush, Push, PushMessage, PushResult, PushSender, PushToken};
use serde_json::{Value, json};
use std::sync::{Arc, Mutex};
use std::time::Duration;

#[ui("/shell", app(os_notifications = true, inbox = true))]
#[derive(Default)]
struct Shell {}

#[ui("/work")]
#[derive(Default)]
struct Work {}
#[actions]
impl Work {
    #[button]
    fn report(&self) -> Message {
        Message::success("Report ready").title("Reports").persistence("inbox").key("r1")
    }
}

type Sent = Arc<Mutex<Vec<(PushMessage, Vec<PushToken>)>>>;
/// It no longer knows the token `gone`, and breaks for a message that says so.
struct Sender(Sent);
impl PushSender for Sender {
    fn send<'a>(&'a self, message: &'a PushMessage, tokens: &'a [PushToken]) -> mateu::Pending<'a, PushResult> {
        self.0.lock().unwrap().push((message.clone(), tokens.to_vec()));
        Box::pin(async move {
            Ok(PushResult { unregistered: tokens.iter().filter(|t| t.token == "gone").map(|t| t.token.clone()).collect(), ..PushResult::default() })
        })
    }
}

fn app(push: Option<Push>) -> Mateu {
    let app = Mateu::new().page::<Shell>().page::<Work>().log(|_| {});
    push.into_iter().fold(app, |app, push| app.push(push)).build().unwrap()
}

fn who(name: &str) -> RequestContext {
    RequestContext { identity: (!name.is_empty()).then(|| Identity::named(name)), ..RequestContext::default() }
}

async fn register(app: &Mateu, request: &RequestContext, parameters: Value) -> Value {
    app.answer(&json!({"route": "/shell", "serverSideType": "Shell", "actionId": "_push-register", "parameters": parameters}), request).await.unwrap()
}

async fn names(push: &Push, owner: &str) -> Vec<String> {
    push.tokens().of(owner).await.unwrap().into_iter().map(|t| t.token).collect()
}

#[tokio::test]
async fn what_is_kept_in_the_inbox_goes_to_the_phones() {
    let sent = Sent::default();
    let push = Push::new(Sender(sent.clone()));
    let app = app(Some(push.clone()));
    let first = register(&app, &who("ana"), json!({"token": "t1", "platform": "ios", "deviceId": "d1", "ui": "javascript:x"})).await;
    assert_eq!(first["fragments"][0]["data"], json!({"_push": {"registered": true}}));
    register(&app, &who("ana"), json!({"token": "gone"})).await;
    let kept = push.tokens().of("ana").await.unwrap()[0].clone();
    assert_eq!(kept, PushToken { token: "t1".into(), platform: Some("ios".into()), device_id: Some("d1".into()), ui: None });
    app.answer(&json!({"route": "/work", "serverSideType": "Work", "actionId": "report"}), &who("ana")).await.unwrap();
    app.answer(&json!({"route": "/work", "serverSideType": "Work", "actionId": "report"}), &who("luis")).await.unwrap();
    for _ in 0..100 {
        if names(&push, "ana").await.len() == 1 {
            break;
        }
        tokio::time::sleep(Duration::from_millis(5)).await;
    }
    assert_eq!(names(&push, "ana").await, ["t1"]);
    let sent = sent.lock().unwrap().clone();
    assert_eq!((sent.len(), sent[0].0.title.as_str(), sent[0].0.text.as_deref(), sent[0].0.id.as_deref()), (1, "Reports", Some("Report ready"), Some("r1")));
    app.answer(&json!({"route": "/shell", "actionId": "_push-unregister", "parameters": {"token": "t1"}}), &who("")).await.unwrap();
    assert!(names(&push, "ana").await.is_empty());
}

#[tokio::test]
async fn a_phone_nobody_would_write_to_is_not_kept() {
    let push = Push::new(Sender(Sent::default()));
    let on = app(Some(push.clone()));
    let registered = |answer: Value| answer["fragments"][0]["data"]["_push"]["registered"] == true;
    let session = RequestContext { session_id: Some("s1".into()), ..who("") };
    assert!(registered(register(&on, &session, json!({"token": "t2"})).await));
    assert_eq!(names(&push, &Push::session("s1")).await, ["t2"]);
    assert!(!registered(register(&on, &who(""), json!({"token": "t3"})).await));
    let off = app(None);
    assert!(!registered(register(&off, &who("ana"), json!({"token": "t4"})).await));
    let wrong = register(&on, &who("ana"), json!({"token": "has space"})).await;
    assert_eq!(wrong["messages"][0]["text"], "A push token is needed.");
    for (app, pushes) in [(&on, true), (&off, false)] {
        let shell = app.answer(&json!({"route": "/shell"}), &who("ana")).await.unwrap()["fragments"][0]["component"]["metadata"].clone();
        assert_eq!((shell["osNotifications"] == true, shell["pushNotifications"] == true), (true, pushes));
    }
}

#[tokio::test]
async fn expo_gets_a_hundred_at_a_time() {
    let calls = Arc::new(Mutex::new(Vec::<Fetch>::new()));
    let kept = calls.clone();
    let push = Push::new(
        ExpoPush::new(move |call| {
            let count = serde_json::from_str::<Vec<Value>>(call.body.as_deref().unwrap()).unwrap().len();
            let mut all = kept.lock().unwrap();
            all.push(call);
            let second = all.len() > 1;
            async move {
                let mut tickets = vec![json!({"status": "ok"}); count];
                tickets[0] = json!({"status": "error", "message": "no", "details": {"error": "DeviceNotRegistered"}});
                Ok(if second { Fetched { status: 500, body: String::new() } } else { Fetched { status: 200, body: json!({"data": tickets}).to_string() } })
            }
        })
        .access_token("s3cret"),
    );
    let tokens: Vec<_> = (0..130).map(|n| PushToken { token: format!("t{n}"), ui: Some("https://app.example".into()), ..PushToken::default() }).collect();
    let expo = ExpoPush::new(|_| async { Err("down".into()) });
    let down = expo.send(&PushMessage::new("Hi"), &tokens).await.unwrap();
    assert_eq!((down.accepted, down.problems.len()), (0, 2));
    // The store keeps ten of each: enough to see one call.
    for token in &tokens[..10] {
        push.tokens().register("ana", token.clone()).await.unwrap();
    }
    let result = push.send("ana", PushMessage::new("").text("Come").route("/orders/1")).await.unwrap();
    assert_eq!((result.accepted, names(&push, "ana").await.len()), (9, 9));
    let call = calls.lock().unwrap()[0].clone();
    assert!(call.url == ExpoPush::URL && call.headers.contains(&("Authorization".into(), "Bearer s3cret".into())));
    let first = &serde_json::from_str::<Value>(call.body.as_deref().unwrap()).unwrap()[0];
    let data = json!({"ui": "https://app.example", "route": "/orders/1"});
    assert_eq!(first, &json!({"to": "t0", "title": "Notification", "body": "Come", "data": data, "sound": "default", "channelId": "mateu"}));
    assert!(push.send("ana", PushMessage::new("Again")).await.unwrap().problems[0].contains("500"));
}

#[test]
fn expo_needs_something_that_calls() {
    assert!(Mateu::new().expo_push(true).build().unwrap_err().0.contains("MateuBuilder::fetcher"));
}
