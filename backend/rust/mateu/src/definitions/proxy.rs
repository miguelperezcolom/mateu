//! The calls the server makes for the page (`proxy: true`), so that the browser never sees their secrets. The page
//! says which one by its name: neither the address nor the headers ever come from the request.

use super::url::Scope;
use crate::Mateu;
use crate::component::Json;
use crate::core::increment::Increment;
use crate::core::validation::is_blank;
use serde_json::{Value, json};
use std::pin::Pin;
use std::time::Duration;

/// A call to another server, ready to be sent as it is.
///
/// Do not follow redirects: its headers may carry secrets, and they would go wherever the answer said.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Fetch {
    pub method: String,
    pub url: String,
    pub headers: Vec<(String, String)>,
    pub body: Option<String>,
    pub timeout: Duration,
}

/// What the other server said.
#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct Fetched {
    pub status: u16,
    pub body: String,
}

/// The answer of what makes the calls; the error is logged, never shown.
pub type Fetching = Pin<Box<dyn Future<Output = Result<Fetched, String>> + Send>>;
pub(crate) type Fetcher = dyn Fn(Fetch) -> Fetching + Send + Sync;

const MAX_TEXT: usize = 300;
const MAX_ERRORS: usize = 50;

/// Why a call has no answer. `reason` is for the log.
struct Failure {
    status: u16,
    reason: String,
    detail: Option<String>,
    fields: Json,
}

impl Failure {
    fn new(reason: impl Into<String>) -> Box<Self> {
        Box::new(Self { status: 0, reason: reason.into(), detail: None, fields: Json::new() })
    }

    fn increment(self, message: &str) -> Increment {
        let suffix = if self.status > 0 { format!(" (HTTP {})", self.status) } else { String::new() };
        let mut error = json!({"status": self.status, "message": format!("{message}{suffix}")});
        if let Some(detail) = self.detail {
            error["detail"] = detail.into();
        }
        if !self.fields.is_empty() {
            error["fieldErrors"] = self.fields.into();
        }
        data("_restfetchError", error)
    }
}

pub fn data(name: &str, value: Value) -> Increment {
    Increment { app_data: Some(Json::from_iter([(name.to_string(), value)])), ..Increment::default() }
}

/// How the calls are made.
pub struct Proxy<'a> {
    pub mateu: &'a Mateu,
    /// The parameters of the address of the page.
    pub route: Json,
}

impl Proxy<'_> {
    fn request(&self, call: &Json, state: &Json) -> Result<Fetch, Box<Failure>> {
        let text = |name: &str| call.get(name).and_then(Value::as_str).unwrap_or_default();
        let definitions = self.mateu.definitions();
        let secret = |name: &str| definitions.secret(name);
        let scope = Scope { state, route: &self.route, secret: &secret };
        let mut url = scope.url(text("url")).map_err(Failure::new)?;
        if url.starts_with('/') && !url.starts_with("//") {
            let own = definitions
                .self_base_url
                .as_deref()
                .map(|u| u.trim().trim_end_matches('/'))
                .filter(|u| is_http(u) && host(u).is_some_and(|h| !h.contains(['/', '?', '#', ' '])));
            url = own.ok_or_else(|| Failure::new("a relative url needs self_base_url or MATEU_SELF_BASE_URL"))?.to_string() + &url;
        }
        if !is_http(&url) {
            return Err(Failure::new("not an http(s) url"));
        }
        let method = Some(text("method")).filter(|m| !m.is_empty()).unwrap_or("GET").to_uppercase();
        let mut headers = vec![("Accept".to_string(), "application/json".to_string())];
        let mut in_json = false;
        for (name, value) in call.get("headers").and_then(Value::as_object).into_iter().flatten() {
            let value = value.as_str().unwrap_or_default();
            in_json |= name.eq_ignore_ascii_case("content-type") && value.to_lowercase().contains("json");
            headers.retain(|(n, _)| !n.eq_ignore_ascii_case(name));
            headers.push((name.clone(), scope.fill(value, |v| v.replace(['\r', '\n', '\0'], ""))));
        }
        // Inside the quotes of a JSON body a value is escaped: it cannot close them and add members.
        let escape = |v: String| {
            let quoted = Value::from(v.as_str()).to_string();
            if in_json { quoted[1..quoted.len() - 1].to_string() } else { v }
        };
        let body = Some(text("body")).filter(|b| !b.is_empty() && method != "GET" && method != "HEAD").map(|b| scope.fill(b, escape));
        Ok(Fetch { method, url, headers, body, timeout: Duration::from_secs(30) })
    }

    async fn fetch(&self, call: &Json, state: &Json) -> Result<Value, Box<Failure>> {
        let answer = async {
            let fetcher =
                self.mateu.definitions().fetcher.as_ref().ok_or_else(|| Failure::new("nothing makes the calls of the server: set MateuBuilder::fetcher"))?;
            let answer = fetcher(self.request(call, state)?).await.map_err(Failure::new)?;
            if answer.status >= 300 {
                let said = serde_json::from_str::<Value>(answer.body.trim()).ok();
                return Err(Box::new(Failure {
                    status: answer.status,
                    reason: format!("HTTP {}", answer.status),
                    detail: message_of(&answer.body, said.as_ref()),
                    fields: said.as_ref().map(field_errors).unwrap_or_default(),
                }));
            }
            if answer.body.trim().is_empty() {
                return Ok(json!({}));
            }
            serde_json::from_str(&answer.body).map_err(|_| Failure::new("the answer is not JSON"))
        }
        .await;
        if let Err(failure) = &answer {
            let url = call.get("url").and_then(Value::as_str).unwrap_or("?");
            self.mateu.log(&format!("The call to {url} failed: {}", failure.reason));
        }
        answer
    }

    /// The answer of one call.
    pub async fn answer(&self, call: &Json, state: &Json) -> Increment {
        match self.fetch(call, state).await {
            Ok(value) => data("_restfetch", value),
            Err(failure) => failure.increment("Request failed"),
        }
    }

    /// One call for each of the rows, and how many failed. Whether all did, too.
    pub async fn for_each(&self, call: &Json, states: impl ExactSizeIterator<Item = Json>) -> (Increment, bool) {
        let (mut failures, count) = (vec![], states.len());
        for state in states {
            failures.extend(self.fetch(call, &state).await.err());
        }
        let failed = failures.len();
        let answer = match failures.into_iter().next() {
            Some(first) => first.increment(&format!("{failed} of {count} failed")),
            None => data("_restfetch", json!({})),
        };
        (answer, failed == count)
    }
}

/// What follows the scheme.
fn host(url: &str) -> Option<&str> {
    url.split_once("://").map(|(_, rest)| rest).filter(|rest| !rest.is_empty())
}

fn is_http(url: &str) -> bool {
    host(url).is_some() && ["http://", "https://"].iter().any(|s| url.get(..s.len()).is_some_and(|u| u.eq_ignore_ascii_case(s)))
}

fn clipped(text: &str) -> Option<String> {
    let clean = text.split(|c: char| c.is_whitespace() || c.is_control()).filter(|w| !w.is_empty()).collect::<Vec<_>>().join(" ");
    if clean.chars().count() > MAX_TEXT {
        return Some(clean.chars().take(MAX_TEXT - 1).chain(['…']).collect());
    }
    Some(clean).filter(|c| !c.is_empty())
}

/// What an error says that a person can read.
fn message_of(body: &str, said: Option<&Value>) -> Option<String> {
    match said {
        Some(Value::Object(members)) => ["message", "detail", "error", "title"].iter().find_map(|name| {
            let value = members.get(*name)?;
            clipped(value.as_str().or(value["message"].as_str())?)
        }),
        Some(Value::String(_)) | None => {
            let text = body.trim();
            let readable = !text.starts_with(['<', '[', '{']) && text.chars().count() <= MAX_TEXT;
            if readable { clipped(text) } else { None }
        }
        Some(_) => None,
    }
}

fn field_name(raw: &str) -> Option<String> {
    let name = raw.trim().trim_start_matches('#');
    let name = match name.strip_prefix('/') {
        Some(pointer) => pointer.replace('/', "."),
        None => name.strip_prefix("$.").unwrap_or(name).to_string(),
    };
    Some(name).filter(|n| !is_blank(&n.as_str().into()) && n != "$")
}

/// The fields an error names, with what it says of each.
fn field_errors(said: &Value) -> Json {
    let text = |entry: &Value, names: &[&str]| names.iter().find_map(|n| clipped(entry[*n].as_str()?));
    let location = |entry: &Value| {
        let parts: Vec<_> = entry["loc"].as_array()?.iter().map(crate::core::way::text_of).collect();
        let roots = ["body", "query", "path", "header", "cookie"];
        let from = usize::from(parts.first().is_some_and(|p| roots.contains(&p.as_str())));
        Some(parts[from..].join(".")).filter(|p| !p.is_empty())
    };
    for container in ["errors", "invalid-params", "invalidParams", "fieldErrors", "violations", "detail"] {
        let mut out = Json::new();
        let mut add = |field: Option<String>, message: Option<String>| {
            if let (Some(field), Some(message)) = (field, message)
                && out.len() < MAX_ERRORS
            {
                out.entry(field).or_insert(message.into());
            }
        };
        match &said[container] {
            Value::Array(entries) => entries.iter().for_each(|entry| {
                let names = ["field", "name", "property", "propertyPath", "param", "pointer", "path"];
                let field = names.iter().find_map(|n| field_name(entry[*n].as_str()?)).or_else(|| location(entry));
                add(field, text(entry, &["message", "reason", "detail", "msg", "defaultMessage", "title"]));
            }),
            Value::Object(members) => members.iter().for_each(|(name, value)| {
                let first = value.as_str().or_else(|| value.as_array()?.iter().find_map(Value::as_str));
                add(field_name(name), first.and_then(clipped));
            }),
            _ => {}
        }
        if !out.is_empty() {
            return out;
        }
    }
    Json::new()
}
