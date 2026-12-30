//! The YAML files of a folder, read once, when the application starts: a file that cannot be read may have been
//! closing something, so the application does not start without it.

use crate::BuildError;
use crate::component::Json;
use crate::model::plain_number;
use serde_json::Value;
use std::path::Path;
use yaml_rust2::parser::{Event, MarkedEventReceiver, Parser};
use yaml_rust2::scanner::Marker;
use yaml_rust2::{Yaml, YamlLoader};

/// A file, by its path under the folder: `partials/address.yaml`.
#[derive(Debug)]
pub struct SpecFile {
    pub name: String,
    pub data: Value,
    pub text: String,
}

impl SpecFile {
    /// Its name with no folder and no extension.
    pub fn stem(&self) -> &str {
        without_extension(self.name.rsplit('/').next().unwrap_or_default())
    }
    /// The line of the value under these names.
    pub fn line_of(&self, path: &[String]) -> Option<usize> {
        let mut finder = Finder { path, at: vec![], line: None };
        Parser::new_from_str(&self.text).load(&mut finder, false).ok()?;
        finder.line
    }
    pub fn kind(&self) -> &str {
        self.data["type"].as_str().unwrap_or_default()
    }
}

/// Where the parser is, to say where a value begins.
struct Finder<'p> {
    path: &'p [String],
    /// What is open: of a map, the name of the value being read, or none while a name is; of a list, nothing.
    at: Vec<Option<Option<String>>>,
    line: Option<usize>,
}

impl MarkedEventReceiver for Finder<'_> {
    fn on_event(&mut self, event: Event, mark: Marker) {
        let is_end = matches!(event, Event::MappingEnd | Event::SequenceEnd);
        if is_end {
            self.at.pop();
        } else if !matches!(event, Event::Alias(_) | Event::Scalar(..) | Event::MappingStart(..) | Event::SequenceStart(..)) {
            return;
        } else if let (Some(Some(name @ None)), Event::Scalar(text, ..)) = (self.at.last_mut(), &event) {
            *name = Some(text.clone());
            return;
        } else if self.line.is_none()
            && self.at.len() == self.path.len()
            && self.at.iter().zip(self.path).all(|(at, name)| at.as_ref() == Some(&Some(name.clone())))
        {
            self.line = Some(mark.line());
        }
        match event {
            Event::MappingStart(..) => self.at.push(Some(None)),
            Event::SequenceStart(..) => self.at.push(None),
            // A value ended: what follows in its map is a name.
            _ => {
                if let Some(Some(name)) = self.at.last_mut() {
                    *name = None;
                }
            }
        }
    }
}

pub fn without_extension(name: &str) -> &str {
    name.strip_suffix(".yaml").or_else(|| name.strip_suffix(".yml")).unwrap_or(name)
}

pub fn read(folder: &Path) -> Result<Vec<SpecFile>, BuildError> {
    let mut out = vec![];
    walk(folder, "", &mut out)?;
    Ok(out)
}

fn walk(folder: &Path, prefix: &str, out: &mut Vec<SpecFile>) -> Result<(), BuildError> {
    let unread = |at: &str, why: &dyn std::fmt::Display| BuildError(format!("{at}: {why}"));
    let entries = std::fs::read_dir(folder).map_err(|e| unread(&folder.display().to_string(), &e))?;
    let mut entries = entries.collect::<Result<Vec<_>, _>>().map_err(|e| unread(&folder.display().to_string(), &e))?;
    entries.sort_by_key(std::fs::DirEntry::file_name);
    for entry in entries {
        let name = format!("{prefix}{}", entry.file_name().to_string_lossy());
        // A link to a folder is not followed: it could lead back here. A link to a file is.
        if entry.file_type().map_err(|e| unread(&name, &e))?.is_dir() {
            walk(&entry.path(), &format!("{name}/"), out)?;
        } else if name.ends_with(".yaml") || name.ends_with(".yml") {
            let text = match std::fs::read_to_string(entry.path()) {
                Err(e) if e.kind() == std::io::ErrorKind::IsADirectory => continue,
                text => text.map_err(|e| unread(&name, &e))?,
            };
            let data = parse(&text).map_err(|why| unread(&name, &why))?;
            out.push(SpecFile { name, data, text });
        }
    }
    Ok(())
}

pub fn parse(text: &str) -> Result<Value, String> {
    let documents = YamlLoader::load_from_str(text).map_err(|e| format!("line {}: {}", e.marker().line(), e.info()))?;
    match &documents[..] {
        [] => Ok(Value::Null),
        [document] => json(document),
        _ => Err("more than one document in the file".into()),
    }
}

fn json(yaml: &Yaml) -> Result<Value, String> {
    Ok(match yaml {
        Yaml::Real(text) => yaml.as_f64().map(plain_number).ok_or(format!("{text} is not a number"))?,
        Yaml::Integer(n) => (*n).into(),
        Yaml::String(text) => text.as_str().into(),
        Yaml::Boolean(b) => (*b).into(),
        Yaml::Array(items) => Value::Array(items.iter().map(json).collect::<Result<_, _>>()?),
        Yaml::Hash(members) => {
            let mut out = Json::new();
            for (key, value) in members {
                let key = match json(key)? {
                    Value::String(key) => key,
                    key @ (Value::Number(_) | Value::Bool(_)) => key.to_string(),
                    _ => return Err("a key that is not a text".into()),
                };
                out.insert(key, json(value)?);
            }
            merged(out)?.into()
        }
        Yaml::Null => Value::Null,
        Yaml::Alias(_) | Yaml::BadValue => return Err("a value that cannot be read".into()),
    })
}

/// `<<: *defaults`: what the map does not say, the ones it names do.
fn merged(mut map: Json) -> Result<Json, String> {
    let from = match map.shift_remove("<<") {
        None => return Ok(map),
        Some(Value::Array(many)) => many,
        Some(one) => vec![one],
    };
    for source in from {
        let Value::Object(members) = source else { return Err("'<<' takes a map or a list of them".into()) };
        for (key, value) in members {
            map.entry(key).or_insert(value);
        }
    }
    Ok(map)
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn yaml_as_the_other_backends_read_it() {
        let text = "base: &base {a: 1, b: 2.50}\nown:\n  <<: *base\n  a: yes\n  on: 2026-01-02\n  n: 2.0\n1: ~\n";
        let read = parse(text).unwrap();
        assert_eq!(read, json!({"base": {"a": 1, "b": 2.5}, "own": {"a": "yes", "on": "2026-01-02", "n": 2, "b": 2.5}, "1": null}));
        assert_eq!(parse("").unwrap(), Value::Null);
    }

    #[test]
    fn an_error_names_the_line() {
        assert!(parse("a: 1\nb: [1, 2\nc: 3").unwrap_err().starts_with("line "));
        assert!(parse("a: 1\na: 2").is_err());
        assert!(parse("a: 1\n---\nb: 2").is_err());
        assert!(parse("a: *nobody").is_err());
    }
}
