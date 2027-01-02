//! A completed wizard shows its result and never does the work again; one of a single step still completes (Java's
//! `WizardCompletedOnceSyncTest`).

use mateu::prelude::*;
use mateu::{Mateu, RequestContext};
use serde_json::{Value, json};
use std::collections::HashMap;
use std::sync::Mutex;

static TIMES: Mutex<Option<HashMap<String, usize>>> = Mutex::new(None);

fn ran(who: &str) {
    *TIMES.lock().unwrap().get_or_insert_default().entry(who.into()).or_default() += 1;
}

fn times(who: &str) -> usize {
    TIMES.lock().unwrap().get_or_insert_default().get(who).copied().unwrap_or_default()
}

#[ui("/report", title = "Report", wizard)]
#[derive(Default)]
struct Report {
    what: String,
    #[field(step = 2)]
    number: String,
}
impl Wizard for Report {}
#[actions]
impl Report {
    #[wizard_completion]
    fn finish(&mut self) -> Effect {
        // Each case of the test says what it is in the field, and is counted apart.
        ran(&self.what);
        let ok = || Effect::from(Message::success("created"));
        match self.what.as_str() {
            "nothing" => Effect::None,
            "message" => ok(),
            "itself" => Effect::Refresh,
            "messages" | "said" => Effect::Many(vec![ok(), Message::warning("no stock").into()]),
            "command" => Effect::Many(vec![ok(), UiCommand::dispatch_event("orders-changed", Value::Null).into()]),
            "error" => Message::error("no").into(),
            _ => Effect::Many(vec![ok(), Message::error("no").into()]),
        }
    }
}

#[ui("/one-step", title = "One", wizard)]
#[derive(Default)]
struct OneStep {
    what: String,
}
impl Wizard for OneStep {}
#[actions]
impl OneStep {
    #[wizard_completion]
    fn finish(&mut self) {
        ran("one");
    }
}

async fn run(route: &str, state: Value) -> Value {
    let app = Mateu::new().page::<Report>().page::<OneStep>().build().unwrap();
    let rq = json!({"route": route, "consumedRoute": route, "actionId": "finish", "componentState": state, "initiatorComponentId": "x"});
    app.answer(&rq, &RequestContext::default()).await.unwrap_or_else(|refused| json!(format!("refused {refused}")))
}

#[tokio::test]
async fn it_shows_its_result_and_no_finish() {
    for kind in ["nothing", "message", "itself", "messages", "command"] {
        let done = run("/report", json!({"what": kind, "__step": 1})).await;
        let page = done.to_string();
        assert!(page.contains("\"fieldId\":\"number\"") && !page.contains("\"actionId\":\"finish\""), "{kind}: {page}");
        // pressed again on a page that was left open
        let state = done["fragments"][0]["state"].clone();
        run("/report", state).await;
        assert_eq!(times(kind), 1, "{kind}");
    }
}

#[tokio::test]
async fn an_error_stays_on_the_step() {
    for kind in ["error", "errors"] {
        let page = run("/report", json!({"what": kind, "__step": 1})).await.to_string();
        assert!(!page.contains("\"fieldId\":\"number\""), "{kind}: {page}");
    }
}

#[tokio::test]
async fn a_wizard_of_one_step_runs() {
    run("/one-step", json!({"what": "Leak", "__step": 1})).await;
    assert_eq!(times("one"), 1);
}

#[tokio::test]
async fn what_it_said_is_shown() {
    let done = run("/report", json!({"what": "said", "__step": 1})).await;
    assert_eq!(done["messages"].as_array().unwrap().len(), 2, "{done}");
}
