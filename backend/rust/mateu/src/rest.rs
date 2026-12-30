//! Calls to other servers, written in code: where a list has its rows, a field its options, a form its values, and what a
//! button does. The browser makes them, unless they say `proxy`: then the server does, with
//! [`MateuBuilder::fetcher`](crate::MateuBuilder::fetcher), and their headers and their body (where a `${secret.X}` is
//! written) never leave it.

use crate::component::Json;
use crate::definitions::call_of;
use crate::meta::{RestAction, RestData, RestListing, RestOptions, StepUp};
use serde_json::{Value, json};

/// A call. With `source`, the one of that name in the catalogue, but for what is said here.
#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct RestCall {
    pub source: Option<String>,
    pub url: Option<String>,
    pub method: Option<String>,
    pub headers: Vec<(String, String)>,
    pub body: Option<String>,
    /// Where the rows or the options are in the answer: `data.items`.
    pub items_path: Option<String>,
    pub value_path: Option<String>,
    pub label_path: Option<String>,
    /// The server makes it.
    pub proxy: bool,
}

impl RestCall {
    pub fn get(url: impl Into<String>) -> Self {
        Self { url: Some(url.into()), ..Self::default() }
    }
    pub fn post(url: impl Into<String>) -> Self {
        Self { method: Some("POST".into()), ..Self::get(url) }
    }
    /// The one of the catalogue with that name.
    pub fn named(source: impl Into<String>) -> Self {
        Self { source: Some(source.into()), ..Self::default() }
    }
    pub fn header(mut self, name: impl Into<String>, value: impl Into<String>) -> Self {
        self.headers.push((name.into(), value.into()));
        self
    }
    pub fn body(mut self, body: impl Into<String>) -> Self {
        self.body = Some(body.into());
        self
    }
    pub fn items_path(mut self, path: impl Into<String>) -> Self {
        self.items_path = Some(path.into());
        self
    }
    /// Where the value and the text of each option are.
    pub fn option_paths(mut self, value: impl Into<String>, label: impl Into<String>) -> Self {
        (self.value_path, self.label_path) = (Some(value.into()), Some(label.into()));
        self
    }
    pub fn proxied(mut self) -> Self {
        self.proxy = true;
        self
    }

    /// Whether it says where to call.
    pub(crate) fn goes_somewhere(&self) -> bool {
        [&self.source, &self.url].into_iter().flatten().any(|text| !text.trim().is_empty())
    }

    /// With a name, only what is said here: it is what wins over the catalogue.
    pub(crate) fn wire(&self, method: &str) -> Json {
        let headers: Json = self.headers.iter().map(|(name, value)| (name.clone(), value.as_str().into())).collect();
        let method = self.method.as_deref().or(self.source.is_none().then_some(method));
        let call = json!({
            "ref": self.source, "url": self.url, "method": method, "body": self.body, "itemsPath": self.items_path, "valuePath": self.value_path,
            "labelPath": self.label_path, "headers": headers, "proxy": self.proxy,
        });
        call_of(&call).unwrap_or_default()
    }
}

/// For the parts of a screen written in code: `Listing::new("rooms").rows_source(RestCall::named("rooms"))`. What is proxied is
/// also said in [`Page::rest_calls`](crate::hooks::Page::rest_calls): the server only makes the calls it knows.
impl From<RestCall> for Value {
    fn from(call: RestCall) -> Self {
        call.wire("GET").into()
    }
}

macro_rules! calls {
    ($($options:ty { $($member:ident)* })*) => {$(
        impl $options {
            pub(crate) fn call(&self) -> RestCall {
                let call = RestCall {
                    source: self.source.clone(), url: self.url.clone(), method: self.method.clone(), headers: self.headers.clone(),
                    body: self.body.clone(), proxy: self.proxy, ..RestCall::default()
                };
                $(let call = RestCall { $member: self.$member.clone(), ..call };)*
                call
            }
        }
    )*};
}
calls! { RestOptions { items_path value_path label_path } RestListing { items_path } RestData {} RestAction {} }

/// What a call of a page is for.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum RestUse {
    Options,
    Rows,
    Action,
    Data,
}

impl RestUse {
    pub(crate) fn name(self) -> &'static str {
        match self {
            RestUse::Options => "options",
            RestUse::Rows => "rows",
            RestUse::Action => "action",
            RestUse::Data => "data",
        }
    }
}

/// A call a page makes from a part of it written in code: `id` is that of the field, the list or the button.
#[derive(Debug, Clone)]
pub struct DeclaredCall {
    pub used_for: RestUse,
    pub id: String,
    pub call: RestCall,
}

impl DeclaredCall {
    pub fn new(used_for: RestUse, id: impl Into<String>, call: RestCall) -> Self {
        Self { used_for, id: id.into(), call }
    }
    pub(crate) fn wire(&self) -> Json {
        self.call.wire(if self.used_for == RestUse::Action { "POST" } else { "GET" })
    }
}

/// An entry of the catalogue, for [`MateuBuilder::rest_source`](crate::MateuBuilder::rest_source). One with the same name
/// in `sources.yaml` takes its place.
#[derive(Debug, Clone, Default)]
pub struct RestSource {
    pub name: String,
    pub call: RestCall,
    /// The type of each field of its rows, for the tools that read the catalogue.
    pub fields: Vec<(String, String)>,
    pub total_path: Option<String>,
    pub description: Option<String>,
    /// The user confirms who they are before the server calls it, whatever asks for it.
    pub step_up: Option<StepUp>,
}

impl RestSource {
    pub fn new(name: impl Into<String>, call: RestCall) -> Self {
        Self { name: name.into(), call, ..Self::default() }
    }

    /// As it is written in `sources.yaml`.
    pub(crate) fn node(&self) -> Value {
        let fields: Json = self.fields.iter().map(|(name, kind)| (name.clone(), kind.as_str().into())).collect();
        let step_up = self.step_up.as_ref().map(|s| json!({"maxAge": s.max_age_seconds.map(|s| format!("PT{s}S")), "method": s.method}));
        json!({"stepUp": step_up, "name": self.name, "source": self.call.wire("GET"), "fields": fields, "totalPath": self.total_path, "description": self.description})
    }
}
