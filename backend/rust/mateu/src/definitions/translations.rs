//! The texts of the application by language: the `type: Translations` files, and the ones of `translations/<locale>.yaml`.
//!
//! A text names one as `${i18n.orders.title}`. It is resolved here, for the language of each request, so what goes to the
//! browser is the text already.

use super::files::{SpecFile, without_extension};
use crate::core::build::said;
use serde_json::Value;
use std::collections::BTreeMap;

const FOLDER: &str = "translations/";
const FALLBACK: &str = "en";

#[derive(Debug)]
pub struct Translations {
    /// By language (`es-es`) and by key (`orders.title`).
    texts: BTreeMap<String, BTreeMap<String, String>>,
    fallback: String,
}

impl Default for Translations {
    fn default() -> Self {
        Self { texts: BTreeMap::new(), fallback: FALLBACK.into() }
    }
}

fn normal(locale: &str) -> String {
    locale.trim().replace('_', "-").to_lowercase()
}

/// The names down to a message that is not one.
type Wrong = Vec<String>;

fn flatten(prefix: &str, messages: &Value, out: &mut BTreeMap<String, String>) -> Result<(), Wrong> {
    for (name, value) in messages.as_object().into_iter().flatten() {
        let key = if prefix.is_empty() { name.clone() } else { format!("{prefix}.{name}") };
        match value {
            Value::Null => {}
            Value::Object(_) => flatten(&key, value, out).map_err(|mut path| {
                path.insert(0, name.clone());
                path
            })?,
            Value::Array(_) => return Err(vec![name.clone()]),
            Value::String(text) => drop(out.insert(key, text.clone())),
            other => drop(out.insert(key, other.to_string())),
        }
    }
    Ok(())
}

/// Whether a file has the texts of a language, and no page.
pub fn is_translations(file: &SpecFile) -> bool {
    file.kind() == "Translations" || (file.data.is_object() && file.data["type"].is_null() && file.name.starts_with(FOLDER))
}

/// The key of an expression at the beginning of `text`, and what comes after it: `${i18n.orders.title} (3)`.
fn expression(text: &str) -> Option<(&str, &str)> {
    let rest = text.strip_prefix("${")?.trim_start().strip_prefix("i18n.")?;
    let end = rest.find(|c: char| !(c.is_ascii_alphanumeric() || matches!(c, '_' | '.' | '-'))).unwrap_or(rest.len());
    let (key, after) = rest.split_at(end);
    let after = after.trim_start().strip_prefix('}')?;
    key.starts_with(|c: char| c.is_ascii_alphanumeric() || c == '_').then_some((key, after))
}

/// Whether `text` is an expression and nothing else.
pub fn names_a_text(text: &str) -> bool {
    expression(text.trim()).is_some_and(|(_, after)| after.is_empty())
}

impl Translations {
    /// `fallback`: the language of the texts another one does not have.
    pub fn read(files: &[SpecFile], fallback: Option<String>) -> Result<Self, (String, String)> {
        let mut out = Self { fallback: fallback.unwrap_or_else(|| FALLBACK.into()), ..Self::default() };
        for file in files.iter().filter(|f| is_translations(f)) {
            let wrong = |path: &[String], why: String| {
                let at = file.line_of(path).map(|line| format!("line {line}: ")).unwrap_or_default();
                (file.name.clone(), at + &why)
            };
            let messages = &file.data["messages"];
            if !(messages.is_object() || messages.is_null()) {
                return Err(wrong(&["messages".into()], "'messages' takes the texts by their keys".into()));
            }
            let named = without_extension(file.name.rsplit('/').next().unwrap_or_default());
            let locale = normal(said(file.data["locale"].as_str()).unwrap_or(named));
            flatten("", messages, out.texts.entry(locale).or_default()).map_err(|path| {
                let why = format!("the message '{}' is a list, not a text", path.join("."));
                wrong(&[vec!["messages".into()], path].concat(), why)
            })?;
        }
        Ok(out)
    }

    /// The text of a key: in the language asked for, in the one it is a variety of, or in the one there always is.
    pub fn message(&self, key: &str, locale: Option<&str>) -> Option<&str> {
        [locale.unwrap_or_default(), &self.fallback].into_iter().map(normal).find_map(|locale| {
            let of = |name: &str| self.texts.get(name)?.get(key).map(String::as_str);
            of(&locale).or_else(|| of(locale.split_once('-')?.0))
        })
    }

    /// `text` with its expressions resolved. One that nobody translates is its key, and `missing` is told.
    pub fn interpolate(&self, text: &str, locale: Option<&str>, missing: &mut dyn FnMut(&str)) -> String {
        let mut out = String::new();
        let mut rest = text;
        while let Some(at) = rest.find("${") {
            out.push_str(&rest[..at]);
            rest = &rest[at..];
            // `\${` is a text that says it, and no expression.
            let is_said = out.bytes().rev().take_while(|b| *b == b'\\').count() % 2 == 1;
            match expression(rest).filter(|_| !is_said) {
                Some((key, after)) => {
                    out.push_str(self.message(key, locale).unwrap_or_else(|| {
                        missing(key);
                        key
                    }));
                    rest = after;
                }
                None => {
                    out.push_str("${");
                    rest = &rest[2..];
                }
            }
        }
        out + rest
    }
}

/// Every text in a tree, changed.
pub fn each_text(node: &mut Value, change: &mut dyn FnMut(&str) -> String) {
    match node {
        Value::String(text) if text.contains("i18n.") => *text = change(text),
        Value::Array(items) => items.iter_mut().for_each(|n| each_text(n, change)),
        Value::Object(members) => members.values_mut().for_each(|n| each_text(n, change)),
        _ => {}
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::definitions::files::parse;

    fn read(files: &[(&str, &str)]) -> Result<Translations, (String, String)> {
        let files: Vec<_> = files.iter().map(|(name, text)| SpecFile { name: name.to_string(), data: parse(text).unwrap(), text: text.to_string() }).collect();
        Translations::read(&files, None)
    }

    #[test]
    fn a_text_is_looked_for_from_the_language_to_the_fallback() {
        let texts = read(&[
            ("translations/en.yaml", "messages: {orders: {title: Orders, only: English, count: 3}}"),
            ("anywhere.yaml", "{type: Translations, locale: es, messages: {orders: {title: Pedidos}}}"),
            ("translations/es_MX.yaml", "messages: {orders.title: Órdenes}"),
        ])
        .unwrap();
        let mut missing = vec![];
        let mut say = |text: &str, locale: Option<&str>| texts.interpolate(text, locale, &mut |key| missing.push(key.to_string()));
        assert_eq!(say("${i18n.orders.title}", Some("es-ES")), "Pedidos");
        assert_eq!(say("${ i18n.orders.title }", Some("es-MX")), "Órdenes");
        assert_eq!(say("« ${i18n.orders.only} ${i18n.orders.count} »", Some("es-ES")), "« English 3 »");
        assert_eq!(say("${i18n.orders.title}", None), "Orders");
        assert_eq!(say("${i18n.none.here}!", Some("es")), "none.here!");
        assert_eq!(say(r"\${i18n.orders.title} \\${i18n.orders.title}", None), r"\${i18n.orders.title} \\Orders");
        for kept in ["${state.i18n.x}", "${i18n.}", "${i18n.a b}", "${i18n.a", "${", "plain"] {
            assert_eq!(say(kept, None), kept);
        }
        assert_eq!(missing, ["none.here"]);
    }

    #[test]
    fn a_file_with_no_texts_is_a_mistake() {
        assert!(read(&[("translations/es.yaml", "messages: [a]")]).is_err());
        assert!(read(&[("translations/es.yaml", "messages: {a: [b]}")]).is_err());
        assert!(read(&[("translations/es.yaml", "messages:")]).is_ok());
    }
}
