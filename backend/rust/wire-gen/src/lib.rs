//! `wire-schema.json` → the Rust types of the wire.
//!
//! `cargo run -p wire-gen` rewrites `mateu/src/wire/generated.rs`; the test of this crate fails while
//! the committed file is not what the schema says.

use serde_json::{Map, Value};
use std::fmt::Write;
use std::path::{Path, PathBuf};

pub fn schema_path() -> PathBuf {
    Path::new(env!("CARGO_MANIFEST_DIR")).join("../../shared/uidl/wire-schema.json")
}

pub fn output_path() -> PathBuf {
    Path::new(env!("CARGO_MANIFEST_DIR")).join("../mateu/src/wire/generated.rs")
}

pub fn generate(schema: &Value) -> String {
    let mut out = String::from(
        "// GENERATED from backend/shared/uidl/wire-schema.json by `cargo run -p wire-gen`: do not edit.\n\n\
         use super::{wire_enum, wire_object, wire_union};\n\
         use serde_json::Value;\n\
         use std::collections::BTreeMap;\n\n",
    );
    let _ = writeln!(out, "/// The version of the wire these types describe.\npub const WIRE_VERSION: &str = {:?};\n", text(&schema["version"]));
    let empty = Map::new();
    let defs = schema["$defs"].as_object().unwrap_or(&empty);
    let mut names: Vec<&String> = defs.keys().collect();
    names.sort();
    for name in names {
        definition(&mut out, name, &defs[name], defs);
    }
    out
}

fn definition(out: &mut String, name: &str, def: &Value, defs: &Map<String, Value>) {
    if let Some(values) = def["enum"].as_array() {
        let _ = writeln!(out, "wire_enum! {{ {name} {{");
        for value in values {
            let value = text(value);
            let _ = writeln!(out, "    {} = {value:?},", variant(value));
        }
        out.push_str("} }\n\n");
    } else if let Some(options) = def["oneOf"].as_array() {
        let _ = writeln!(out, "wire_union! {{ {name} {{");
        for option in options {
            let target = reference(option);
            let tag = text(&defs[target]["properties"]["type"]["const"]);
            let _ = writeln!(out, "    {tag}({target}),");
        }
        out.push_str("} }\n\n");
    } else {
        let empty = Map::new();
        let properties = def["properties"].as_object().unwrap_or(&empty);
        let tag = text(&properties.get("type").unwrap_or(&Value::Null)["const"]);
        let tag = if tag.is_empty() { String::new() } else { format!(" {tag:?}") };
        let _ = writeln!(out, "wire_object! {{ {name}{tag} {{");
        for (key, property) in properties {
            if property.get("const").is_none() {
                let _ = writeln!(out, "    {} {key:?}: {},", member(key), rust_type(property));
            }
        }
        out.push_str("} }\n\n");
    }
}

fn rust_type(property: &Value) -> String {
    if property.get("$ref").is_some() {
        return format!("Box<{}>", reference(property));
    }
    match text(&property["type"]) {
        "string" => "String".into(),
        "boolean" => "bool".into(),
        "integer" => "i64".into(),
        "number" => "f64".into(),
        "array" => {
            let items = rust_type(&property["items"]);
            let items = items.strip_prefix("Box<").and_then(|t| t.strip_suffix('>')).unwrap_or(&items);
            format!("Vec<{items}>")
        }
        "object" => match property.get("additionalProperties") {
            Some(Value::Object(values)) if !values.is_empty() => {
                let values = rust_type(&property["additionalProperties"]);
                let values = values.strip_prefix("Box<").and_then(|t| t.strip_suffix('>')).unwrap_or(&values);
                format!("BTreeMap<String, {values}>")
            }
            _ => "BTreeMap<String, Value>".into(),
        },
        _ => "Value".into(),
    }
}

fn text(value: &Value) -> &str {
    value.as_str().unwrap_or_default()
}

fn reference(value: &Value) -> &str {
    text(&value["$ref"]).rsplit('/').next().unwrap_or_default()
}

fn variant(value: &str) -> String {
    let name = pascal(value);
    if name == "Self" { "Own".into() } else { name }
}

fn pascal(value: &str) -> String {
    if value.contains('_') || value.chars().all(|c| !c.is_lowercase()) {
        return value.split('_').map(|w| first_upper(&w.to_lowercase())).collect();
    }
    first_upper(value)
}

fn first_upper(word: &str) -> String {
    let mut chars = word.chars();
    chars.next().map(|c| c.to_uppercase().collect::<String>() + chars.as_str()).unwrap_or_default()
}

fn member(key: &str) -> String {
    let mut out = String::new();
    for c in key.chars() {
        if c.is_uppercase() {
            out.push('_');
        }
        out.extend(c.to_lowercase());
    }
    if ["type", "ref", "loop", "async", "move"].contains(&out.as_str()) { format!("r#{out}") } else { out }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_committed_types_are_what_the_schema_says() {
        let schema = serde_json::from_str(&std::fs::read_to_string(schema_path()).unwrap()).unwrap();
        let committed = std::fs::read_to_string(output_path()).unwrap();
        assert!(committed == generate(&schema), "stale wire types: run `cargo run -p wire-gen` and commit the result");
    }
}
