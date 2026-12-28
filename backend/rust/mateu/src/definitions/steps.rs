//! What an action does in the browser, with no trip to the server.

use crate::core::build::{obj, said};
use crate::core::way::text_of;
use serde_json::{Value, json};

const FLOW_VERSION: i32 = 1;

/// A flow with a condition or a branch waits for its steps: the browser is told all of it.
fn waits(step: &Value) -> bool {
    let conditional = !step["when"].is_null() && step["when"].as_str().is_none_or(|w| !w.trim().is_empty());
    conditional || !step["onSuccess"].is_null() || !step["onError"].is_null()
}

/// The commands of some steps. `of_shell`: the shell knows fewer of them, and leaves out the ones it does not.
pub fn commands(steps: &[Value], of_shell: bool) -> Vec<Value> {
    if steps.iter().any(waits) {
        return vec![json!({"type": "Flow", "data": {"v": FLOW_VERSION, "steps": steps}})];
    }
    steps.iter().filter_map(|s| command(s, of_shell)).map(|c| obj(c).into()).collect()
}

fn command(step: &Value, of_shell: bool) -> Option<Value> {
    let payload = if of_shell { "detail" } else { "payload" };
    let event = |detail: &Value| {
        let mut out = json!({"eventName": step["event"]});
        if !detail.is_null() {
            out[payload] = detail.clone();
        }
        out
    };
    Some(match step["type"].as_str().unwrap_or_default() {
        "Navigate" => json!({"type": "NavigateTo", "data": step["route"]}),
        "Emit" => json!({"type": "DispatchEvent", "data": event(&step["payload"])}),
        "CloseOverlay" if said(step["event"].as_str()).is_none() => json!({"type": "CloseModal"}),
        "CloseOverlay" => json!({"type": "CloseModal", "data": event(if of_shell { &Value::Null } else { &step["payload"] })}),
        "RunAction" => {
            let mut data = json!({"actionId": step["actionId"]});
            if !of_shell && !step["parameters"].is_null() {
                data["parameters"] = step["parameters"].clone();
            }
            json!({"type": "RunAction", "data": data})
        }
        "MarkClean" => json!({"type": "MarkAsClean"}),
        "MarkDirty" => json!({"type": "MarkAsDirty"}),
        _ if of_shell => return None,
        "Message" => json!({"type": "ShowMessage", "data": step}),
        _ => json!({"type": text_of(&step["type"]), "data": step}),
    })
}
