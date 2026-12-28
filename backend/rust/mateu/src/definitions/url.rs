//! The `${…}` of a call the server makes. A value is data: it never changes where the call goes, nor the shape of its
//! address. Only what is configured (`${secret.X}`) may be in the origin.

use crate::component::Json;
use crate::core::expression::Expression;
use crate::core::way::text_of;
use serde_json::{Value, json};
use std::fmt::Write;

/// What an expression can name.
pub struct Scope<'a> {
    pub state: &'a Json,
    pub route: &'a Json,
    pub secret: &'a (dyn Fn(&str) -> Option<String> + Send + Sync),
}

/// All but the characters that mean nothing in an address.
pub fn encoded(value: &str) -> String {
    value.bytes().fold(String::new(), |mut out, b| {
        if b.is_ascii_alphanumeric() || b"-_.~".contains(&b) {
            out.push(b as char);
        } else {
            let _ = write!(out, "%{b:02X}");
        }
        out
    })
}

fn plain(value: &Value) -> String {
    match value {
        Value::Object(money) if money.contains_key("value") && money.contains_key("currency") => plain(&money["value"]),
        value => text_of(value),
    }
}

fn name(text: &str) -> bool {
    !text.is_empty() && text.chars().all(|c| c.is_alphanumeric() || matches!(c, '_' | '$'))
}

fn secret_name(expression: &str) -> Option<&str> {
    expression.strip_prefix("secret.").filter(|n| !n.is_empty() && n.chars().all(|c| c.is_ascii_alphanumeric() || matches!(c, '_' | '.' | '-')))
}

/// `x` in `encodeURIComponent(x)`, when that is all there is.
fn encode_argument(expression: &str) -> Option<&str> {
    let inside = expression.strip_prefix("encodeURIComponent")?.trim().strip_prefix('(')?.strip_suffix(')')?;
    let mut depth = 0;
    let mut quote = None;
    let mut chars = inside.chars();
    while let Some(c) = chars.next() {
        match (quote, c) {
            (Some(_), '\\') => drop(chars.next()),
            (Some(q), c) if c == q => quote = None,
            (Some(_), _) => {}
            (None, '\'' | '"' | '`') => quote = Some(c),
            (None, '(') => depth += 1,
            (None, ')') if depth == 0 => return None,
            (None, ')') => depth -= 1,
            _ => {}
        }
    }
    (depth == 0 && quote.is_none()).then_some(inside)
}

impl Scope<'_> {
    /// The text an expression stands for; nothing when it names nothing or cannot be read.
    pub fn text(&self, expression: &str) -> String {
        let expression = expression.trim();
        if let Some(path) = expression.strip_prefix("state.").filter(|p| p.split('.').all(name)) {
            let nested = || {
                let mut parts = path.split('.');
                let first = self.state.get(parts.next()?)?;
                parts.try_fold(first, |value, part| value.get(part))
            };
            return self.state.get(path).or_else(nested).map(plain).unwrap_or_default();
        }
        if let Some(value) = expression.strip_prefix("route.").filter(|p| name(p)) {
            return self.route.get(value).map(plain).unwrap_or_default();
        }
        if let Some(name) = secret_name(expression) {
            return (self.secret)(name).unwrap_or_default();
        }
        if let Some(inner) = encode_argument(expression) {
            return encoded(&self.text(inner));
        }
        let mut secrets = Json::new();
        for part in expression.split("secret.").skip(1) {
            let name: String = part.chars().take_while(|c| c.is_ascii_alphanumeric() || *c == '_').collect();
            if let Some(value) = (self.secret)(&name) {
                secrets.insert(name, value.into());
            }
        }
        let scope = json!({"state": self.state, "route": self.route, "secret": secrets});
        let scope = scope.as_object().cloned().unwrap_or_default();
        Expression::parse(expression).and_then(|e| e.text(&scope)).unwrap_or_default()
    }

    /// A template of a header or of a body.
    pub fn fill(&self, template: &str, escape: impl Fn(String) -> String) -> String {
        let filled = replaced(template, |expression, _, _| Ok(escape(self.text(expression))));
        filled.unwrap_or_default()
    }

    /// The address of a call, each value encoded for its place; an error for a value that would choose the server or
    /// climb in the path.
    pub fn url(&self, template: &str) -> Result<String, String> {
        let origin = origin_end(template);
        replaced(template, |expression, at, written| {
            let expression = expression.trim();
            let inner = encode_argument(expression);
            let configured = secret_name(inner.unwrap_or(expression).trim()).is_some();
            let value = self.text(expression);
            if !configured && (at < origin || authority_is_open(written)) {
                return Err(format!("a value of the page cannot choose the server of {template}"));
            }
            if at < origin {
                return Ok(value);
            }
            let in_path = !literal(&template[..at]).contains(['?', '#']);
            if in_path && (value == "." || value == "..") {
                return Err(format!("a dot segment is not a value for {template}"));
            }
            Ok(if inner.is_some() { value } else { encoded(&value) })
        })
    }
}

/// `template` with each `${…}` replaced; the closure gets the expression, where it is and what is written before it.
fn replaced(template: &str, mut value: impl FnMut(&str, usize, &str) -> Result<String, String>) -> Result<String, String> {
    let mut out = String::new();
    let mut at = 0;
    while let Some(start) = template[at..].find("${").map(|i| at + i) {
        let Some(end) = template[start..].find('}').map(|i| start + i) else { break };
        out += &template[at..start];
        out += &value(&template[start + 2..end], start, &out)?;
        at = end + 1;
    }
    out += &template[at..];
    Ok(out)
}

/// What is written in a template, without its `${…}`.
fn literal(template: &str) -> String {
    replaced(template, |_, _, _| Ok(String::new())).unwrap_or_default()
}

/// Where the origin of a template ends: in it, a value would choose the server.
fn origin_end(template: &str) -> usize {
    let after = |from: usize| template[from..].find('}').map_or(template.len(), |i| from + i + 1);
    match (template.find("://"), template.find("${")) {
        (Some(scheme), first) if first.is_none_or(|f| scheme < f) => {
            let mut at = scheme + 3;
            while let Some(c) = template[at..].chars().next() {
                if template[at..].starts_with("${") {
                    at = after(at);
                } else if matches!(c, '/' | '?' | '#') {
                    break;
                } else {
                    at += c.len_utf8();
                }
            }
            at
        }
        (_, Some(0)) => after(0),
        _ => 0,
    }
}

/// `https://api.example`, with nothing yet to say the name of the server is over.
fn authority_is_open(written: &str) -> bool {
    written.split_once("://").is_some_and(|(_, rest)| !rest.contains(['/', '?', '#']))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn url(template: &str, state: Value) -> Result<String, String> {
        let secret = |name: &str| (name == "BASE").then(|| "https://api.example".to_string());
        let route = Json::from_iter([("id".to_string(), "a b".into())]);
        Scope { state: state.as_object().unwrap(), route: &route, secret: &secret }.url(template)
    }

    #[test]
    fn a_value_is_data() {
        let state = json!({"id": "7/../8?x=1", "q": "a&b=c", "price": {"value": 5, "currency": "EUR"}, "deep": {"er": "é"}});
        assert_eq!(url("https://x.example/p/${state.id}", state.clone()).unwrap(), "https://x.example/p/7%2F..%2F8%3Fx%3D1");
        assert_eq!(url("/p?q=${state.q}&p=${state.price}", state.clone()).unwrap(), "/p?q=a%26b%3Dc&p=5");
        assert_eq!(url("/p/${encodeURIComponent(state.q)}", state.clone()).unwrap(), "/p/a%26b%3Dc");
        assert_eq!(url("/p/${state.deep.er}/${route.id}", state.clone()).unwrap(), "/p/%C3%A9/a%20b");
        assert_eq!(url("/p/${state.q ? 'yes' : 'no'}/${state.nothing}", state).unwrap(), "/p/yes/");
    }

    #[test]
    fn a_value_does_not_choose_the_server() {
        let state = json!({"host": "evil.example", "port": "80@evil.example", "dots": ".."});
        assert_eq!(url("${secret.BASE}/p", state.clone()).unwrap(), "https://api.example/p");
        for template in [
            "https://${state.host}/p",
            "https://a.example${state.host}/p",
            "${state.host}/p",
            "${secret.BASE}${state.host}",
            "${secret.BASE}:${state.port}/p",
            "${secret.BASE + state.host}/p",
            "/p/${state.dots}/q",
            "/p/${encodeURIComponent(state.dots)}",
        ] {
            assert!(url(template, state.clone()).is_err(), "{template}");
        }
    }
}
