//! What the browser posts, and what answering it needs at hand.

use super::access::{Kept, Who};
use super::registry::normalize_route;
use crate::component::Json;
use crate::context::RequestContext;
use crate::definitions::query_of;
use crate::{Mateu, effect::ActionError};
use serde_json::Value;
use std::sync::OnceLock;

use super::confirmed::Confirmed;
use super::increment::Increment;
use super::live::Followed;
use super::once::Once;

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

    /// `context` with what the browser asks of it, for the application's code.
    pub fn told(&self, context: &RequestContext) -> RequestContext {
        let text = |v: Value| v.as_str().map_or_else(|| v.to_string(), String::from);
        RequestContext {
            route: self.path().to_string(),
            query: query_of(&self.route).into_iter().map(|(k, v)| (k, text(v))).collect(),
            action_id: self.action_id.clone(),
            app_state: self.app_state.clone(),
            ..context.clone()
        }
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
    pub kept: &'a Kept,
    pub once: &'a Once<'a>,
    pub confirmed: &'a Confirmed,
    /// What the stream of this request gives after its first answer, once it is known that it may.
    pub followed: &'a OnceLock<Followed>,
}

impl<'a> Exchange<'a> {
    pub fn who(&self) -> Who<'a> {
        Who { identity: self.request.identity.as_ref(), kept: self.kept }
    }
}

/// `None`: it is not for this family, the next one is asked.
pub type Answer = Result<Option<Increment>, ActionError>;
