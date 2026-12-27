//! What the browser posts, and what answering it needs at hand.

use super::registry::normalize_route;
use crate::component::Json;
use crate::context::RequestContext;
use crate::{Mateu, effect::ActionError};
use serde_json::Value;

use super::increment::Increment;

/// The body of a request. A member with a value of another type is as if it had not come.
#[derive(Debug, Clone, Default)]
pub struct Rq {
    pub route: String,
    pub consumed_route: Option<String>,
    pub action_id: String,
    pub server_side_type: Option<String>,
    pub initiator: String,
    pub component_state: Json,
    pub app_state: Json,
    pub parameters: Json,
    pub trigger: String,
    pub control_id: Option<String>,
}

impl Rq {
    pub fn read(body: &Value) -> Self {
        let text = |name: &str| body.get(name).and_then(Value::as_str).map(String::from);
        let object = |name: &str| body.get(name).and_then(Value::as_object).cloned().unwrap_or_default();
        let origin = &body["origin"];
        let kinds = ["click", "shortcut", "trigger", "event", "agent", "system"];
        Self {
            route: text("route").as_deref().map(final_address).unwrap_or_default(),
            consumed_route: text("consumedRoute").as_deref().map(final_address),
            action_id: text("actionId").unwrap_or_default(),
            server_side_type: text("serverSideType").filter(|t| !t.is_empty()),
            initiator: text("initiatorComponentId").unwrap_or_default(),
            component_state: object("componentState"),
            app_state: object("appState"),
            parameters: object("parameters"),
            trigger: origin["kind"].as_str().filter(|k| kinds.contains(k)).unwrap_or("unknown").into(),
            control_id: origin["controlId"].as_str().map(String::from),
        }
    }

    pub fn parameter(&self, name: &str) -> Option<&str> {
        self.parameters.get(name).and_then(Value::as_str)
    }

    /// `true` when the browser asks for a page, not for something to happen in it.
    pub fn is_load(&self) -> bool {
        self.action_id.is_empty()
    }

    pub fn path(&self) -> &str {
        normalize_route(self.route.split('?').next().unwrap_or_default())
    }
}

/// An address as everything that reads it takes it: no two slashes go together before the `?`.
pub fn final_address(address: &str) -> String {
    let (path, query) = address.split_at(address.find('?').unwrap_or(address.len()));
    let mut out = String::with_capacity(address.len());
    for c in path.chars() {
        if c != '/' || !out.ends_with('/') {
            out.push(c);
        }
    }
    out + query
}

/// One request and who it is for: what every family of screens is given to answer.
#[derive(Clone, Copy)]
pub struct Exchange<'a> {
    pub mateu: &'a Mateu,
    pub request: &'a RequestContext,
    pub rq: &'a Rq,
}

/// `None`: it is not for this family, the next one is asked.
pub type Answer = Result<Option<Increment>, ActionError>;

#[cfg(test)]
mod tests {
    use super::final_address;
    use serde_json::Value;

    /// `final` of `who-sees-what/addresses.json`, as `addresses.test.ts`.
    #[test]
    fn an_address_is_read_in_one_way() {
        let file = concat!(env!("CARGO_MANIFEST_DIR"), "/../../../conformance/who-sees-what/addresses.json");
        let table: Value = serde_json::from_str(&std::fs::read_to_string(file).unwrap()).unwrap();
        let cases = table["final"].as_array().unwrap();
        assert_eq!(cases.len(), 13);
        for case in cases {
            assert_eq!(final_address(case[0].as_str().unwrap()), case[1].as_str().unwrap());
        }
    }
}
