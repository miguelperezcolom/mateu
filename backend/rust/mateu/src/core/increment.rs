//! The answer: what changes in the browser.

use super::build::obj;
use super::request::Rq;
use crate::component::Json;
use crate::effect::Answers;
use serde_json::{Value, json};
use std::sync::{Arc, Mutex, PoisonError};

#[derive(Debug, Clone, Default, PartialEq)]
pub struct Increment {
    pub commands: Vec<Value>,
    pub messages: Vec<Value>,
    pub fragments: Vec<Value>,
    pub banners: Vec<Value>,
    pub append_banners: bool,
    pub app_state: Option<Json>,
    pub app_data: Option<Json>,
    pub rest_sources: Vec<Value>,
    /// The streams the actions answered, each with the request it answers: they are read after the rest.
    pub streams: Vec<Streamed>,
}

/// The stream of an action: whoever sends it on takes it.
#[derive(Debug, Clone)]
pub struct Streamed {
    pub rq: Rq,
    answers: Arc<Mutex<Option<Answers>>>,
}

impl PartialEq for Streamed {
    fn eq(&self, other: &Self) -> bool {
        Arc::ptr_eq(&self.answers, &other.answers)
    }
}

impl Streamed {
    pub fn new(rq: Rq, answers: Answers) -> Self {
        Self { rq, answers: Arc::new(Mutex::new(Some(answers))) }
    }
    pub fn take(&self) -> Option<Answers> {
        self.answers.lock().unwrap_or_else(PoisonError::into_inner).take()
    }
}

impl Increment {
    pub fn message(message: Value) -> Self {
        Self { messages: vec![message], ..Self::default() }
    }
    pub fn fragment(fragment: Value) -> Self {
        Self { fragments: vec![obj(fragment).into()], ..Self::default() }
    }
    pub fn command(command: Value) -> Self {
        Self { commands: vec![command], ..Self::default() }
    }

    pub fn and(mut self, other: Self) -> Self {
        self.commands.extend(other.commands);
        self.messages.extend(other.messages);
        self.fragments.extend(other.fragments);
        self.banners.extend(other.banners);
        self.append_banners |= other.append_banners;
        self.app_state = self.app_state.or(other.app_state);
        self.app_data = self.app_data.or(other.app_data);
        self.rest_sources.extend(other.rest_sources);
        self.streams.extend(other.streams);
        self
    }

    pub fn wire(self) -> Value {
        let mut out = json!({
            "commands": self.commands, "messages": self.messages.into_iter().map(|m| Value::from(obj(m))).collect::<Vec<_>>(),
            "fragments": self.fragments, "wireVersion": crate::wire::WIRE_VERSION,
        });
        if !self.banners.is_empty() {
            out["banners"] = self.banners.into_iter().map(|b| Value::from(obj(b))).collect();
        }
        if self.append_banners {
            out["appendBanners"] = true.into();
        }
        if let Some(state) = self.app_state {
            out["appState"] = state.into();
        }
        if let Some(data) = self.app_data {
            out["appData"] = data.into();
        }
        if !self.rest_sources.is_empty() {
            out["restSources"] = self.rest_sources.into();
        }
        out
    }
}
