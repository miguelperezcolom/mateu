//! The answer: what changes in the browser.

use super::build::obj;
use crate::component::Json;
use serde_json::{Value, json};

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
