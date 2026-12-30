//! The endpoints the screens read, declared once: `sources.yaml`, and what an environment changes of them.

use super::files::SpecFile;
use crate::BuildError;
use crate::component::Json;
use crate::core::build::said;
use crate::core::way::text_of;
use crate::meta::StepUp;
use crate::rest::RestSource;
use serde_json::{Value, json};
use std::collections::{BTreeSet, HashMap};

/// Of a call: where it goes and where the values are in its answer.
const MEMBERS: [&str; 7] = ["ref", "url", "method", "body", "itemsPath", "valuePath", "labelPath"];

#[derive(Debug, Clone)]
struct Catalogued {
    name: String,
    call: Json,
    fields: Json,
    total_path: Option<String>,
    provenance: &'static str,
    description: Option<String>,
}

#[derive(Debug, Default)]
pub struct Sources(Vec<Catalogued>);

fn texts(value: &Value) -> Json {
    value.as_object().into_iter().flatten().map(|(k, v)| (k.clone(), text_of(v).into())).collect()
}

/// A call as a definition writes it: a name of the catalogue, or the call itself.
pub fn call_of(raw: &Value) -> Option<Json> {
    if let Some(name) = raw.as_str() {
        return said(Some(name)).map(|n| Json::from_iter([("ref".to_string(), n.trim().into())]));
    }
    let members = raw.as_object()?;
    let mut out = Json::new();
    for name in MEMBERS {
        if let Some(text) = members.get(name).map(text_of).filter(|t| !t.is_empty()) {
            out.insert(name.into(), if name == "ref" { text.trim().into() } else { text.into() });
        }
    }
    let headers = texts(&raw["headers"]);
    if !headers.is_empty() {
        out.insert("headers".into(), headers.into());
    }
    if raw["proxy"] == true {
        out.insert("proxy".into(), true.into());
    }
    Some(out)
}

/// What the browser may know of a call: nothing of what the server sends when it is the server that makes it.
pub fn for_the_client(mut call: Json) -> Json {
    call.remove("stepUp");
    if is_proxied(&call) {
        call.remove("headers");
        call.remove("body");
    }
    call
}

pub fn is_proxied(call: &Json) -> bool {
    call.get("proxy") == Some(&Value::Bool(true))
}

fn absolute(url: &str) -> bool {
    url.starts_with("//") || url.split_once("://").is_some_and(|(scheme, _)| !scheme.is_empty() && !scheme.contains(['/', '?', '#']))
}

/// `url` at another server: its path and its query stay.
fn rebased(url: &str, base: &str) -> String {
    let path = match url.split_once("://") {
        Some((_, rest)) => rest.find('/').map_or("", |at| &rest[at..]),
        None => url,
    };
    let slash = if path.is_empty() || path.starts_with('/') { "" } else { "/" };
    format!("{}{slash}{path}", base.strip_suffix('/').unwrap_or(base))
}

impl Sources {
    pub fn read(files: &[SpecFile], environment: Option<&str>, coded: &[RestSource], warn: &mut Vec<String>) -> Result<Self, BuildError> {
        let mut out: Vec<Catalogued> = vec![];
        let mut from: HashMap<String, &str> = HashMap::new();
        for file in files.iter().filter(|f| f.name == "sources.yaml" || f.kind() == "Sources") {
            let nodes = if file.data.is_array() { &file.data } else { &file.data["sources"] };
            for node in nodes.as_array().into_iter().flatten() {
                let Some(entry) = catalogued(node) else { continue };
                if let Some(first) = from.insert(entry.name.clone(), &file.name) {
                    return Err(BuildError(format!("the source '{}' is declared twice: in {first} and in {}", entry.name, file.name)));
                }
                out.push(entry);
            }
        }
        for source in coded {
            let known = |all: &[Catalogued]| all.iter().any(|e| e.name == source.name.trim());
            let entry = catalogued(&source.node()).filter(|_| source.call.goes_somewhere() && source.call.source.is_none());
            let entry = entry.ok_or_else(|| BuildError(format!("the source '{}' needs a name and a url", source.name)))?;
            // The file is what whoever runs the application can change.
            if !known(&out) {
                out.push(entry);
            } else if !from.contains_key(&entry.name) {
                return Err(BuildError(format!("the source '{}' is declared twice in code", entry.name)));
            }
        }
        if let Some(name) = said(environment).map(str::trim) {
            match files.iter().find(|f| environment_of(f).as_deref() == Some(name)) {
                Some(file) => out.iter_mut().for_each(|entry| overlay(entry, &file.data["sources"][&entry.name])),
                None => warn.push(format!("no file declares the environment '{name}': the sources stay as they are written")),
            }
        }
        for entry in &out {
            let max_age = ["maxAge", "max_age"].into_iter().find_map(|name| entry.call.get("stepUp")?[name].as_str());
            if let Some(wrong) = max_age.filter(|text| seconds_of(text).is_none()) {
                warn.push(format!("the source '{}' has a stepUp maxAge that is not a duration as PT5M, which is used: '{wrong}'", entry.name));
            }
        }
        // One the user must confirm is never called by the browser: nobody would ask them.
        for entry in out.iter_mut().filter(|e| e.call.contains_key("stepUp")) {
            entry.call.insert("proxy".into(), true.into());
        }
        Ok(Self(out))
    }

    pub fn is_empty(&self) -> bool {
        self.0.is_empty()
    }

    pub fn has_proxied(&self) -> bool {
        self.0.iter().any(|e| is_proxied(&e.call))
    }

    /// A call with what the catalogue says of the source it names; what the call says itself wins.
    pub fn resolve(&self, call: &Json) -> Json {
        let name = call.get("ref").and_then(Value::as_str).unwrap_or_default();
        let mut out = call.clone();
        for (member, value) in self.0.iter().find(|e| e.name == name && !name.is_empty()).into_iter().flat_map(|e| &e.call) {
            if member == "stepUp" || member == "proxy" || out.get(member).is_none_or(|v| said(v.as_str()).is_none() && v.is_string()) {
                out.insert(member.clone(), value.clone());
            }
        }
        out
    }

    /// The catalogue as the browser may know it.
    pub fn wire(&self, names: Option<&BTreeSet<String>>) -> Vec<Value> {
        let named = self.0.iter().filter(|e| names.is_none_or(|n| n.contains(&e.name)));
        named
            .map(|e| {
                let mut out = json!({"name": e.name, "source": for_the_client(e.call.clone()), "provenance": e.provenance});
                if !e.fields.is_empty() {
                    out["fields"] = e.fields.clone().into();
                }
                for (name, value) in [("totalPath", &e.total_path), ("description", &e.description)] {
                    if let Some(value) = value {
                        out[name] = value.as_str().into();
                    }
                }
                out
            })
            .collect()
    }
}

fn catalogued(node: &Value) -> Option<Catalogued> {
    let text = |name: &str| Some(text_of(&node[name])).filter(|t| !t.trim().is_empty());
    let mut call = call_of(&node["source"]).unwrap_or_default();
    for (name, value) in [("method", "GET"), ("valuePath", "value"), ("labelPath", "label")] {
        call.entry(name).or_insert(value.into());
    }
    if let Some(asked) = [&node["stepUp"], &node["step_up"]].into_iter().find(|s| !s.is_null() && **s != false) {
        call.insert("stepUp".into(), asked.clone());
    }
    let url = call.get("url").and_then(Value::as_str).unwrap_or_default().trim();
    let provenance = match text("provenance").as_deref().map(str::trim) {
        Some("generate") => "generate",
        Some("existing") => "existing",
        _ if absolute(url) => "existing",
        _ => "generate",
    };
    Some(Catalogued {
        name: text("name")?.trim().into(),
        fields: texts(&node["fields"]),
        total_path: text("totalPath"),
        description: text("description"),
        provenance,
        call,
    })
}

/// What a source asks the user to confirm: `true`, or how long the proof lasts and with what.
pub fn step_up_of(asked: &Value) -> StepUp {
    let text = |name: &str| asked[name].as_str().filter(|t| !t.trim().is_empty());
    let max_age = text("maxAge").or_else(|| text("max_age"));
    StepUp { actions: vec![], max_age_seconds: max_age.and_then(seconds_of), method: text("method").map(String::from) }
}

/// The seconds of an ISO 8601 duration of days or less: `PT5M`. `None` if it is not one, or is less than one.
fn seconds_of(text: &str) -> Option<i64> {
    let text = text.trim().to_uppercase();
    let (mut total, mut number, mut in_time) = (0.0, String::new(), false);
    for c in text.strip_prefix('P')?.chars() {
        let scale = match c {
            '0'..='9' | '.' => {
                number.push(c);
                continue;
            }
            'T' if !in_time && number.is_empty() => {
                in_time = true;
                continue;
            }
            'D' if !in_time => 86_400.0,
            'H' if in_time => 3_600.0,
            'M' if in_time => 60.0,
            'S' if in_time => 1.0,
            _ => return None,
        };
        total += std::mem::take(&mut number).parse::<f64>().ok()? * scale;
    }
    (number.is_empty() && total >= 1.0).then_some(total as i64)
}

fn environment_of(file: &SpecFile) -> Option<String> {
    let is = file.kind() == "Environment" || (file.name.starts_with("environments/") && file.kind().is_empty());
    is.then(|| said(file.data["name"].as_str()).map_or(file.stem(), str::trim).into())
}

fn overlay(entry: &mut Catalogued, change: &Value) {
    let url = entry.call.get("url").and_then(Value::as_str).unwrap_or_default();
    let url = said(change["url"].as_str()).map(String::from).or_else(|| said(change["baseUrl"].as_str()).map(|base| rebased(url, base)));
    if let Some(url) = url {
        entry.call.insert("url".into(), url.into());
    }
    let headers = texts(&change["headers"]);
    if !headers.is_empty()
        && let Some(own) = entry.call.entry("headers").or_insert(json!({})).as_object_mut()
    {
        own.extend(headers);
    }
    if let Some(proxy) = change["proxy"].as_bool() {
        entry.call.insert("proxy".into(), proxy.into());
    }
}

/// Takes out of what goes to the browser what the server sends in the calls it makes. The state and the data of a screen
/// are the application's, not calls.
pub fn keep_secrets(node: &mut Value, sources: &Sources) {
    match node {
        Value::Array(items) => items.iter_mut().for_each(|n| keep_secrets(n, sources)),
        Value::Object(members) => {
            for (name, value) in members.iter_mut().filter(|(name, _)| !matches!(name.as_str(), "state" | "data" | "initialData")) {
                if (name == "source" || name.ends_with("Source"))
                    && let Value::Object(call) = value
                    && (call.contains_key("headers") || call.contains_key("body"))
                    && is_proxied(&sources.resolve(call))
                {
                    call.remove("headers");
                    call.remove("body");
                }
                keep_secrets(value, sources);
            }
        }
        _ => {}
    }
}

/// The names of the sources an answer names, and whether it carries the catalogue already.
pub fn named_in(node: &Value, refs: &mut BTreeSet<String>, carried: &mut bool) {
    match node {
        Value::Array(items) => items.iter().for_each(|n| named_in(n, refs, carried)),
        Value::Object(members) => {
            *carried |= node["type"] == "App" && node["restSources"].as_array().is_some_and(|s| !s.is_empty());
            for (name, value) in members {
                if (name == "source" || name.ends_with("Source"))
                    && let Some(source) = said(value["ref"].as_str())
                {
                    refs.insert(source.trim().into());
                }
                named_in(value, refs, carried);
            }
        }
        _ => {}
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_url_at_another_server() {
        assert_eq!(rebased("https://a.example/x/y?z=1", "http://b.example/"), "http://b.example/x/y?z=1");
        assert_eq!(rebased("https://a.example", "http://b.example"), "http://b.example");
        assert_eq!(rebased("/x", "http://b.example/v1"), "http://b.example/v1/x");
        assert_eq!(rebased("x", "http://b.example"), "http://b.example/x");
    }

    #[test]
    fn a_proxied_call_keeps_its_secrets() {
        let call = call_of(&json!({"url": "/x", "proxy": true, "headers": {"K": "${secret.K}"}, "body": "b"})).unwrap();
        assert_eq!(Value::from(for_the_client(call)), json!({"url": "/x", "proxy": true}));
    }
}
