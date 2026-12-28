//! The rules of `conformance/README.md`: what does not say the same twice is left out, and so is what is at its
//! default.

use serde_json::{Map, Value};

const VOLATILE: &[&str] = &["id", "structureHash", "generatedAt", "serverSideType", "homeServerSideType"];
/// Off, and saying so means something.
const MEANINGFUL_ZERO: &[&str] = &["duration", "visible", "opened", "open", "searchable", "centered", "asideSticky", "debounceMillis"];

fn is_default(value: &Value) -> bool {
    match value {
        Value::Null | Value::Bool(false) => true,
        Value::Number(n) => n.as_f64() == Some(0.0),
        Value::String(s) => s.is_empty(),
        Value::Array(items) => items.is_empty(),
        Value::Object(members) => members.is_empty(),
        Value::Bool(true) => false,
    }
}

/// `prefix` and what follows it, while it is of `kept`, replaced by `with`.
fn blanked(text: &str, prefix: &str, kept: impl Fn(char) -> bool, with: &str) -> String {
    let mut out = String::new();
    let mut rest = text;
    while let Some((before, after)) = rest.split_once(prefix) {
        let end = after.find(|c| !kept(c)).unwrap_or(after.len());
        out.push_str(before);
        out.push_str(prefix);
        out.push_str(if end > 0 { with } else { "" });
        rest = &after[end..];
    }
    out + rest
}

pub fn normalise(value: &Value) -> Value {
    inside(value, "")
}

fn inside(value: &Value, parent: &str) -> Value {
    match value {
        Value::Array(items) => items.iter().map(|i| inside(i, parent)).collect(),
        Value::Object(members) => {
            let mut keys: Vec<_> = members.keys().collect();
            keys.sort();
            let mut out = Map::new();
            for key in keys {
                if key == "_pageSeal" || (VOLATILE.contains(&key.as_str()) && !(key == "id" && parent == "actions")) {
                    continue;
                }
                let mut one = inside(&members[key], key);
                if key == "_seal" && one.is_string() {
                    one = "<seal>".into();
                }
                let off = one == Value::Bool(false) || one.as_f64() == Some(0.0);
                if !is_default(&one) || (off && MEANINGFUL_ZERO.contains(&key.as_str())) {
                    out.insert(key.clone(), one);
                }
            }
            out.into()
        }
        Value::String(text) => {
            let text = blanked(text, "Reference: ", |c| c.is_ascii_alphanumeric() || c == '-', "<ref>");
            blanked(&text, "_seal=", |c| c != '&' && c != '"', "<seal>").into()
        }
        value => value.clone(),
    }
}

fn short(value: Option<&Value>) -> String {
    value.map_or("nothing".into(), |v| v.to_string().chars().take(160).collect())
}

/// Where two answers differ first.
pub fn difference(actual: &Value, expected: &Value, at: &str) -> Option<String> {
    let differ = |a, e, at: &str| Some(format!("at {at}: {} and it should be {}", short(a), short(e)));
    match (actual, expected) {
        (Value::Object(a), Value::Object(e)) => e.keys().chain(a.keys().filter(|k| !e.contains_key(*k))).find_map(|key| match (a.get(key), e.get(key)) {
            (Some(a), Some(e)) => difference(a, e, &format!("{at}.{key}")),
            (a, e) => differ(a, e, &format!("{at}.{key}")),
        }),
        (Value::Array(a), Value::Array(e)) => (0..a.len().max(e.len())).find_map(|i| match (a.get(i), e.get(i)) {
            (Some(a), Some(e)) => difference(a, e, &format!("{at}[{i}]")),
            (a, e) => differ(a, e, &format!("{at}[{i}]")),
        }),
        (Value::Number(a), Value::Number(e)) if a.as_f64() == e.as_f64() => None,
        (a, e) => (a != e).then(|| differ(Some(a), Some(e), at)).flatten(),
    }
}
