//! The routes written in YAML: which definition or screen each one opens, for whom, and what it starts with.

use super::access::{gates_of, holds_all};
use super::files::SpecFile;
use crate::component::Json;
use crate::context::Identity;
use crate::core::build::said;
use crate::core::way::{self, Level, Stop, parameter, segments, text_of};
use crate::meta::Gate;
use serde_json::Value;
use std::collections::HashMap;

#[derive(Debug, Clone, Default)]
pub struct Entry {
    pub route: String,
    pub layout: Option<String>,
    pub view_model: Option<String>,
    pub state: Json,
    pub fixed: Json,
    pub defaults: Json,
    pub data: Option<Value>,
    /// The page has data or state of the application, besides its own.
    pub more: bool,
    /// What the caller must hold: of the entry, of its file and of the interface that lists the file.
    pub gates: Vec<Gate>,
    pub parent: Option<String>,
    pub title: Option<String>,
    pub kind: Option<&'static str>,
}

#[derive(Debug, Clone, Default, PartialEq)]
pub struct Mount {
    pub base: String,
    pub home: Option<String>,
}

pub struct Match<'r> {
    pub entry: &'r Entry,
    pub params: Json,
}

impl Match<'_> {
    /// What the page starts with: what the route fixes wins, then what the browser says, then the address.
    pub fn state(&self, client: &Json) -> Json {
        let mut out = self.entry.defaults.clone();
        for more in [&self.entry.state, &self.params, client, &self.entry.fixed] {
            out.extend(more.clone());
        }
        out
    }
}

#[derive(Debug, Default)]
pub struct Routes {
    pub entries: Vec<Entry>,
    pub mounts: Vec<Mount>,
    /// The roots that are a copy of their home, and the route of the home.
    homes: HashMap<String, String>,
}

/// A route with no slashes around it and no query.
pub fn norm(route: &str) -> &str {
    route.split('?').next().unwrap_or_default().trim_matches('/')
}

pub fn joined(head: &str, tail: &str) -> String {
    if head.is_empty() || tail.is_empty() { format!("{head}{tail}") } else { format!("{head}/{tail}") }
}

/// The names a file is listed by are relative to the folder, and may start at it.
fn listed_name(name: &str) -> &str {
    name.trim().trim_start_matches("./").trim_start_matches('/')
}

impl Routes {
    pub fn read(files: &[SpecFile], warn: &mut Vec<String>) -> Self {
        let mut out = Self::default();
        let mut listed: HashMap<&str, Vec<Gate>> = HashMap::new();
        for file in files.iter().filter(|f| f.kind() == "UI") {
            let text = |name: &str| file.data[name].as_str().map(norm).unwrap_or_default().to_string();
            let base = if file.data["basePath"].is_null() { text("base_path") } else { text("basePath") };
            out.mounts.push(Mount { base, home: Some(text("home")).filter(|h| !h.is_empty()) });
            let names = match &file.data["routes"] {
                Value::Array(names) => names.iter().filter_map(Value::as_str).collect(),
                one => Vec::from_iter(one.as_str()),
            };
            for name in names {
                listed.entry(listed_name(name)).or_default().extend(gates_of(&file.data));
            }
        }
        for file in files.iter().filter(|f| f.kind() != "UI" && (f.stem() == "routes" || f.kind() == "Routes")) {
            let mut gates = listed.get(file.name.as_str()).cloned().unwrap_or_default();
            gates.extend(gates_of(&file.data));
            let base = file.data["basePath"].as_str().map(norm).unwrap_or_default();
            for raw in file.data["routes"].as_array().into_iter().flatten() {
                out.add(raw, base, None, &gates, warn);
            }
        }
        out.apply_homes(warn);
        out
    }

    fn add(&mut self, raw: &Value, base: &str, parent: Option<&str>, of_file: &[Gate], warn: &mut Vec<String>) {
        let either = |a: &str, b: &str| said(raw[a].as_str().or(raw[b].as_str())).map(|s| s.trim().to_string());
        let object = |name: &str| raw[name].as_object().cloned().unwrap_or_default();
        let route = joined(parent.unwrap_or(base), raw["route"].as_str().map(norm).unwrap_or_default());
        let kind = raw["kind"].as_str().map(|k| k.trim().to_lowercase());
        let known = kind.as_deref().and_then(|k| ["collection", "record"].into_iter().find(|n| *n == k));
        if let (Some(kind), None) = (&kind, known) {
            warn.push(format!("the route '{route}' is of the kind '{kind}', which is neither collection nor record: it is inferred"));
        }
        let mut gates = gates_of(raw);
        gates.extend(of_file.iter().cloned());
        self.entries.push(Entry {
            layout: either("layout", "definition"),
            view_model: either("viewModel", "view_model"),
            state: object("state"),
            fixed: object("fixedParams"),
            defaults: object("defaultParams"),
            data: raw.get("data").cloned(),
            more: raw.get("appData").is_some() || !object("appState").is_empty(),
            gates,
            parent: parent.map(String::from),
            title: raw.get("title").filter(|t| !t.is_null()).map(text_of),
            kind: known,
            route: route.clone(),
        });
        for child in raw["children"].as_array().into_iter().flatten() {
            self.add(child, base, Some(&route), of_file, warn);
        }
    }

    /// An interface with no root of its own starts at its home.
    fn apply_homes(&mut self, warn: &mut Vec<String>) {
        for mount in self.mounts.clone() {
            let Some(home) = &mount.home else { continue };
            if self.homes.contains_key(&mount.base) || self.entries.iter().any(|e| e.route == mount.base) {
                continue;
            }
            let absolute = joined(&mount.base, home);
            match self.entries.iter().find(|e| e.route == absolute).filter(|_| !segments(home).into_iter().any(|s| parameter(s).is_some())) {
                Some(entry) => {
                    self.entries.push(Entry { route: mount.base.clone(), parent: None, ..entry.clone() });
                    self.homes.insert(mount.base, absolute);
                }
                None => warn.push(format!("the interface at '/{}' has its home at '{home}', which is not one of its routes: it is ignored", mount.base)),
            }
        }
    }

    /// The entry that answers the whole route: the one with more of it written as it is.
    pub fn at(&self, route: &str) -> Option<Match<'_>> {
        way::at(&self.entries, norm(route)).map(|(entry, params)| Match { entry, params })
    }

    /// The entries down to the one that answers a route, or the beginning of it.
    pub fn levels(&self, route: &str) -> Vec<Level<'_, Entry>> {
        way::chain(&self.entries, route)
    }

    /// The interface a route is of: the one with the longest base.
    pub fn mount_of(&self, route: &str) -> Mount {
        let path = norm(route);
        let holds = |m: &&Mount| m.base.is_empty() || path.strip_prefix(&m.base).is_some_and(|rest| rest.is_empty() || rest.starts_with('/'));
        self.mounts.iter().rev().filter(holds).max_by_key(|m| m.base.len()).cloned().unwrap_or_default()
    }

    /// The absolute route of a load that names it from the base of its interface.
    pub fn under_mount(&self, route: &str, consumed: &str) -> Option<String> {
        let (consumed, relative) = (norm(consumed), norm(route));
        let placeholder = ["", "_empty", "_no_route", "_no_home_route"];
        if placeholder.contains(&consumed) || placeholder.contains(&relative) || self.at(relative).is_some() {
            return None;
        }
        let absolute = joined(consumed, relative);
        self.at(&absolute).filter(|_| self.mounts.iter().any(|m| m.base == consumed))?;
        Some(format!("/{consumed}/{}", route.trim_start_matches('/')))
    }

    /// Whether some entry keeps the caller from a route. The deepest one that answers it, or the beginning of it, says
    /// so, with all it hangs from.
    pub fn refuses(&self, who: Option<&Identity>, route: &str) -> bool {
        let closed = |levels: &[Level<Entry>]| levels.iter().any(|l| !holds_all(who, &l.of.gates));
        let levels = self.levels(route);
        let home = levels.last().and_then(|l| self.homes.get(l.path.trim_matches('/')));
        closed(&levels) || home.is_some_and(|home| closed(&self.levels(home)))
    }

    /// The same for a definition reached by the name of its file, when it is the one of a route.
    pub fn refuses_file(&self, who: Option<&Identity>, route: &str) -> bool {
        let path = norm(route);
        if path.is_empty() || self.at(path).is_some_and(|m| m.entry.layout.is_some()) {
            return false;
        }
        let served = format!("{path}.yaml").to_lowercase();
        self.entries.iter().any(|entry| {
            let file = entry.layout.as_deref().map(listed_name).map(String::from).unwrap_or_else(|| format!("{}.yaml", entry.route));
            file.to_lowercase() == served && self.refuses(who, &entry.route)
        })
    }

    /// The entries that open a screen in code.
    pub fn opening(&self, screen: &str) -> impl Iterator<Item = &Entry> {
        self.entries.iter().filter(move |e| e.view_model.as_deref() == Some(screen))
    }

    /// The parameters of every level of a route.
    pub fn params(&self, route: &str) -> Json {
        way::parameters_of(&self.levels(route))
    }
}

impl Stop for Entry {
    fn pattern(&self) -> &str {
        &self.route
    }
    fn parent(&self) -> Option<&str> {
        self.parent.as_deref()
    }
    fn kind(&self) -> Option<&str> {
        self.kind
    }
}
