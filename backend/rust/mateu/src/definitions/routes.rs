//! The routes written in YAML: which definition or screen each one opens, for whom, and what it starts with.

use super::access::{gates_of, holds_all};
use super::files::SpecFile;
use crate::component::Json;
use crate::context::Identity;
use crate::core::build::said;
use crate::core::naming::humanize_constant;
use crate::core::registry::decoded;
use crate::meta::Gate;
use serde_json::{Value, json};
use std::collections::{HashMap, HashSet};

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

fn segments(route: &str) -> Vec<&str> {
    if route.is_empty() { vec![] } else { route.split('/').collect() }
}

fn parameter(segment: &str) -> Option<&str> {
    segment.strip_prefix(':').or_else(|| segment.strip_prefix('{')?.strip_suffix('}'))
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
        let given = segments(norm(route));
        let score = |entry: &Entry| {
            let pattern = segments(&entry.route);
            let answers = pattern.len() == given.len() && pattern.iter().zip(&given).all(|(p, g)| p == g || parameter(p).is_some());
            answers.then(|| pattern.iter().filter(|p| parameter(p).is_none()).count())
        };
        let mut best: Option<(&Entry, usize)> = None;
        for entry in &self.entries {
            if let Some(score) = score(entry)
                && best.is_none_or(|(_, s)| score > s)
            {
                best = Some((entry, score));
            }
        }
        let (entry, _) = best?;
        let params = segments(&entry.route).into_iter().zip(given).filter_map(|(p, g)| Some((parameter(p)?.to_string(), decoded(g).into()))).collect();
        Some(Match { entry, params })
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

    /// The entry that answers a route and the ones it hangs from, outermost first.
    pub fn chain(&self, route: &str) -> Vec<&Entry> {
        let mut out = Vec::from_iter(self.at(route).map(|m| m.entry));
        let mut seen: HashSet<&str> = out.iter().map(|e| e.route.as_str()).collect();
        while let Some(parent) = out.last().and_then(|e| e.parent.as_deref()).and_then(|p| self.entries.iter().find(|e| e.route == p)) {
            if !seen.insert(&parent.route) {
                break;
            }
            out.push(parent);
        }
        out.reverse();
        out
    }

    /// Whether some entry keeps the caller from a route. The deepest one that answers it, or the beginning of it, says
    /// so, with all it hangs from.
    pub fn refuses(&self, who: Option<&Identity>, route: &str) -> bool {
        let path = segments(norm(route));
        let closed = |entries: Vec<&Entry>| entries.iter().any(|e| !holds_all(who, &e.gates));
        for n in (path.len().min(1)..=path.len()).rev() {
            let prefix = path[..n].join("/");
            if self.at(&prefix).is_some() {
                return closed(self.chain(&prefix)) || self.homes.get(&prefix).is_some_and(|home| closed(self.chain(home)));
            }
        }
        false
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

    /// The levels that answer a route, each with its own address. Past a child (the record of a list), the child's.
    fn levels(&self, route: &str) -> Vec<(&Entry, String)> {
        let path = segments(norm(route));
        let whole = self.at(&path.join("/")).is_some();
        let leaf = (1..path.len() + usize::from(whole)).rev().map(|n| path[..n].join("/")).find_map(|at| Some((self.at(&at)?.entry, at)));
        let Some((entry, leaf)) = leaf else { return vec![] };
        if !whole && entry.parent.is_none() {
            return vec![];
        }
        let address = |e: &Entry| format!("/{}", path[..segments(&e.route).len()].join("/"));
        self.chain(&leaf).into_iter().map(|e| (e, address(e))).collect()
    }

    /// The parameters of every level of a route.
    pub fn params(&self, route: &str) -> Json {
        self.levels(route).iter().filter_map(|(_, at)| self.at(at)).flat_map(|m| m.params).collect()
    }

    /// The way to a route: its levels, with the names the server can tell.
    pub fn trail(&self, route: &str, title_of: impl Fn(&Entry) -> Option<String>) -> Vec<Value> {
        let levels = self.levels(route);
        if levels.len() < 2 || levels.last().is_none_or(|(_, at)| *at != format!("/{}", norm(route))) {
            return vec![];
        }
        let mut params = Json::new();
        let mut out = vec![];
        for (entry, at) in levels {
            params.extend(self.at(&at).map(|m| m.params).unwrap_or_default());
            let Some(last) = segments(&entry.route).last().copied() else { continue };
            let kind = entry.kind.unwrap_or(if parameter(last).is_some() { "record" } else { "collection" });
            let title = said(entry.title.as_deref()).map(String::from).or_else(|| title_of(entry));
            let label = title.and_then(|t| filled(&t, |name| params.get(name.strip_prefix("route.")?).map(text_of)));
            let label = label.or_else(|| (kind == "collection" && parameter(last).is_none()).then(|| humanize_constant(last)));
            let mut level = json!({"route": at, "kind": kind});
            if let Some(label) = label {
                level["label"] = label.into();
            }
            out.push(level);
        }
        if out.len() < 2 { vec![] } else { out }
    }
}

/// A value as a text; nothing for none.
pub fn text_of(value: &Value) -> String {
    match value {
        Value::Null => String::new(),
        Value::String(text) => text.clone(),
        other => other.to_string(),
    }
}

/// A template with its `${…}` in their places; `None` when one of them has no value.
pub fn filled(template: &str, value: impl Fn(&str) -> Option<String>) -> Option<String> {
    let mut out = String::new();
    let mut rest = template;
    while let Some((before, after)) = rest.split_once("${") {
        let (name, after) = after.split_once('}')?;
        out += before;
        out += &value(name.trim()).filter(|v| !v.trim().is_empty())?;
        rest = after;
    }
    out += rest;
    Some(out.trim().to_string()).filter(|t| !t.is_empty())
}
