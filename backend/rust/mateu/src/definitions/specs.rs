//! The definitions of a folder, put together once, and what each caller sees of them.

use super::access::{DATA, check, gates_of, holds_all, passes, shows};
use super::files::{SpecFile, read, without_extension};
use super::routes::{Routes, norm};
use super::sources::{Sources, call_of};
use super::translations::{Translations, each_text, is_translations};
use crate::BuildError;
use crate::component::Json;
use crate::context::Identity;
use crate::core::build::said;
use crate::meta::Gate;
use crate::rest::RestSource;
use serde_json::{Value, json};
use std::collections::{BTreeMap, BTreeSet, HashMap};
use std::path::Path;

/// The files that are no page.
const CATALOGUES: [&str; 10] = ["UI", "Routes", "Sources", "Types", "Components", "Partial", "Actions", "Translations", "Environment", "Project"];

/// What a reference stands for, kept with the access keys of who names it until they are applied.
const HELD: &str = "\0held";
const MAX_DEPTH: usize = 20;

/// A page of a file, with its parts in place.
#[derive(Debug, Default)]
pub struct Page {
    /// The whole file.
    pub file: Value,
    /// `null` when the file only says something of a screen in code.
    pub layout: Value,
    pub view_model: Option<String>,
}

#[derive(Debug, Default)]
pub struct Specs {
    pub routes: Routes,
    pub sources: Sources,
    pub translations: Translations,
    pub pages: BTreeMap<String, Page>,
    actions: HashMap<String, Vec<Gate>>,
}

/// A call the page declares, by what it feeds.
#[derive(Debug, Clone, PartialEq)]
pub struct Declared {
    pub kind: &'static str,
    pub id: String,
    pub call: Json,
}

/// A page as one caller sees it.
#[derive(Debug, Default)]
pub struct Seen<'s> {
    pub page: Option<&'s Page>,
    pub layout: Value,
    pub actions: Vec<Value>,
    pub triggers: Vec<Value>,
    pub hidden: Vec<String>,
    /// What the caller cannot change, seen or not: the server says its value.
    pub locked: Vec<String>,
    /// The actions the caller cannot run.
    pub refused: Vec<String>,
    pub calls: Vec<Declared>,
}

impl Seen<'_> {
    /// Changes the texts that name one of a language, wherever they are.
    pub fn each_text(&mut self, change: &mut dyn FnMut(&str) -> String) {
        each_text(&mut self.layout, change);
        self.actions.iter_mut().chain(&mut self.triggers).for_each(|n| each_text(n, change));
        self.calls.iter_mut().flat_map(|c| c.call.values_mut()).for_each(|n| each_text(n, change));
    }
}

/// The definition, or whether it is not for the caller.
pub enum Asked<'s> {
    Nothing,
    Refused,
    Page(Box<Seen<'s>>),
}

fn attributes_of(target: &str) -> &'static [&'static str] {
    match target {
        "GridColumn" => &["label", "dataType", "stereotype", "style", "cssClasses", "align", "width", "autoWidth", "tones"],
        "FormField" => &[
            "label",
            "dataType",
            "stereotype",
            "placeholder",
            "description",
            "required",
            "readOnly",
            "options",
            "optionsSource",
            "min",
            "max",
            "step",
            "colspan",
            "style",
            "cssClasses",
            "tones",
        ],
        _ => &[
            "label",
            "dataType",
            "stereotype",
            "style",
            "cssClasses",
            "align",
            "width",
            "autoWidth",
            "tones",
            "placeholder",
            "description",
            "required",
            "readOnly",
            "options",
            "optionsSource",
            "min",
            "max",
            "step",
            "colspan",
        ],
    }
}

fn empty(value: &Value) -> bool {
    match value {
        Value::Null => true,
        Value::String(text) => text.is_empty(),
        Value::Array(items) => items.is_empty(),
        Value::Object(members) => members.is_empty(),
        _ => false,
    }
}

fn is_layout(node: &Value) -> bool {
    said(node["type"].as_str()).is_some_and(|kind| !CATALOGUES.contains(&kind))
}

/// `nodes` under the access keys of what names them.
fn held(holder: &Value, nodes: Vec<Value>) -> Vec<Value> {
    let mut keys: Json = super::access::KEYS.iter().filter_map(|k| Some((k.to_string(), holder.get(*k)?.clone()))).collect();
    if keys.is_empty() {
        return nodes;
    }
    keys.insert(HELD.into(), nodes.into());
    vec![keys.into()]
}

/// The catalogues the definitions use, while they are put together.
#[derive(Default)]
struct Parts<'f> {
    partials: HashMap<&'f str, &'f Value>,
    components: HashMap<&'f str, &'f Value>,
    types: HashMap<&'f str, &'f Value>,
}

/// The nodes of a catalogue: the file itself, or a member of it.
fn entries<'f>(file: &'f SpecFile, member: &str) -> impl Iterator<Item = &'f Value> {
    let nodes = if file.data.is_array() { &file.data } else { &file.data[member] };
    nodes.as_array().into_iter().flatten()
}

impl<'f> Parts<'f> {
    fn read(files: &'f [SpecFile]) -> Self {
        let mut out = Self::default();
        for file in files {
            let is = |stem: &str, kind: &str| file.stem() == stem || file.kind() == kind;
            if file.data.is_object() {
                out.partials.insert(&file.name, &file.data);
                if file.name.starts_with("partials/") || file.kind() == "Partial" {
                    out.partials.insert(without_extension(file.name.strip_prefix("partials/").unwrap_or(&file.name)), &file.data);
                }
            }
            if is("types", "Types") {
                out.types.extend(entries(file, "types").filter_map(|n| Some((said(n["id"].as_str())?.trim(), n))));
            }
            if is("components", "Components") {
                out.components.extend(entries(file, "components").filter_map(|n| Some((said(n["name"].as_str())?, n))));
            }
        }
        out
    }

    /// A partial by its name, or by the path of its file: only what is in the folder has been read.
    fn partial(&self, name: &str) -> Option<&'f Value> {
        let path = name.strip_prefix("classpath:").unwrap_or(name).trim_start_matches('/');
        let path = path.strip_prefix("specs/ui/").unwrap_or(path);
        self.partials.get(name).or_else(|| self.partials.get(path).filter(|_| path.ends_with(".yaml") || path.ends_with(".yml"))).copied()
    }

    /// The node with every reference in it replaced by what it names. `within`: the references around it.
    fn expand(&self, node: &Value, within: &mut Vec<String>) -> Result<Value, String> {
        Ok(match node {
            Value::Array(items) => {
                let mut out = vec![];
                for item in items {
                    if item["type"] == "Partial" { out.extend(self.expand_partial(item, within)?) } else { out.push(self.expand(item, within)?) }
                }
                out.into()
            }
            Value::Object(_) if node["type"] == "ComponentRef" => {
                let name = node["ref"].as_str().unwrap_or_default();
                let entry = self.components.get(name).ok_or(format!("'{name}' is not a component of components.yaml"))?;
                let piece = self.inside(format!("component {name}"), within, |within| self.expand(&entry["component"], within))?;
                held(node, held(entry, vec![piece])).pop().unwrap_or_default()
            }
            Value::Object(members) => {
                let mut out = Json::new();
                for (name, value) in members {
                    if name != "fieldType" {
                        out.insert(name.clone(), if DATA.contains(&name.as_str()) { value.clone() } else { self.expand(value, within)? });
                    }
                }
                if let Some(name) = members.get("fieldType").and_then(Value::as_str) {
                    let of_type = self.types.get(name.trim()).ok_or(format!("'{name}' is not a field type of types.yaml"))?;
                    for attribute in attributes_of(out.get("type").and_then(Value::as_str).unwrap_or_default()) {
                        if !empty(&of_type[*attribute]) && out.get(*attribute).is_none_or(Value::is_null) {
                            out.insert(attribute.to_string(), of_type[*attribute].clone());
                        }
                    }
                }
                out.into()
            }
            other => other.clone(),
        })
    }

    fn expand_partial(&self, node: &Value, within: &mut Vec<String>) -> Result<Vec<Value>, String> {
        let name = node["ref"].as_str().unwrap_or_default();
        let partial = self.partial(name).ok_or(format!("there is no partial '{name}'"))?;
        let several = partial["content"].is_array() && (partial["type"].is_null() || partial["type"] == "Partial");
        let content = match partial {
            p if several => p["content"].clone(),
            p if !p["layout"].is_null() => json!([p["layout"]]),
            p => json!([p]),
        };
        let nodes = self.inside(format!("partial {name}"), within, |within| self.expand(&content, within))?;
        let nodes = nodes.as_array().cloned().unwrap_or_default();
        // A file that is itself the component keeps its keys on it.
        let own = if several || !partial["layout"].is_null() { held(partial, nodes) } else { nodes };
        Ok(held(node, own))
    }

    fn inside<T>(&self, name: String, within: &mut Vec<String>, expand: impl FnOnce(&mut Vec<String>) -> Result<T, String>) -> Result<T, String> {
        if within.contains(&name) || within.len() > MAX_DEPTH {
            return Err(format!("the {name} is inside itself"));
        }
        within.push(name);
        let out = expand(within);
        within.pop();
        out
    }
}

/// What a definition asks for and this backend does not do: better no application than one that ignores a rule.
fn unsupported(node: &Value) -> Option<String> {
    match node {
        Value::Array(items) => items.iter().find_map(unsupported),
        Value::Object(members) => {
            if members.get("stepUp").is_some_and(|s| !s.is_null() && *s != false) {
                return Some("'stepUp' only counts on a source of sources.yaml".into());
            }
            members.iter().filter(|(name, _)| !DATA.contains(&name.as_str())).find_map(|(_, n)| unsupported(n))
        }
        _ => None,
    }
}

/// The locks of a file that close what they are on: on a route, a file of routes, a UI or an action.
fn closing_locks(node: &Value, of: Option<&str>) -> BTreeSet<&'static str> {
    if let Some(items) = node.as_array() {
        return items.iter().flat_map(|child| closing_locks(child, of)).collect();
    }
    let Some(members) = node.as_object() else { return BTreeSet::new() };
    let closes = of.is_some() || node["type"] == "UI" || node["type"] == "Routes" || node["routes"].is_array();
    let mut found: BTreeSet<_> = ["disabledUnless", "readOnlyUnless"].into_iter().filter(|key| closes && !node[*key].is_null()).collect();
    if of == Some("actions") {
        return found;
    }
    for (name, child) in members {
        match (name.as_str(), of) {
            ("routes" | "actions", _) => found.extend(closing_locks(child, Some(name))),
            (_, None) => found.extend(closing_locks(child, None)),
            ("children", _) => found.extend(closing_locks(child, Some("routes"))),
            _ => {}
        }
    }
    found
}

impl Specs {
    pub fn load(folder: &Path, environment: Option<&str>, coded: &[RestSource], fallback: Option<String>, warn: &mut Vec<String>) -> Result<Self, BuildError> {
        let files = read(folder)?;
        let parts = Parts::read(&files);
        let routes = Routes::read(&files, warn);
        let translations = Translations::read(&files, fallback).map_err(|(file, why)| BuildError(format!("{file}: {why}")))?;
        let mut out = Self { sources: Sources::read(&files, environment, coded, warn)?, translations, ..Self::default() };
        for file in &files {
            check(&file.name, &file.data)?;
            let list = ["routes", "actions"].into_iter().find(|n| *n == file.stem() && file.data.is_array());
            let locks: Vec<String> = closing_locks(&file.data, list).into_iter().map(|key| format!("'{key}'")).collect();
            if !locks.is_empty() {
                warn.push(format!("{}: {} on a route, a UI or an action closes it to whoever does not meet it: there is nothing there to show read-only. Write access: there; for a read-only page, put the key on its layout", file.name, locks.join(" and ")));
            }
            let wrong = |why: String| BuildError(format!("{}: {why}", file.name));
            if file.stem() == "actions" || file.kind() == "Actions" {
                out.actions.extend(entries(file, "actions").filter_map(|a| Some((said(a["id"].as_str())?.trim().to_string(), gates_of(a)))));
            }
            let layout = if file.data["layout"].is_null() { &file.data } else { &file.data["layout"] };
            let view_model = said(file.data["viewModel"].as_str()).map(|v| v.trim().to_string());
            let no_page =
                CATALOGUES.contains(&file.kind()) || is_translations(file) || file.name.starts_with("partials/") || file.name.starts_with("environments/");
            if no_page || !(is_layout(layout) || view_model.is_some() || !file.data["layoutDelta"].is_null()) {
                continue;
            }
            if let Some(why) = unsupported(&file.data) {
                return Err(wrong(why));
            }
            let layout = if is_layout(layout) { parts.expand(layout, &mut vec![]).map_err(wrong)? } else { Value::Null };
            if file.name.ends_with(".yml") && !routes.entries.iter().any(|e| e.layout.as_deref().is_some_and(|l| file_name(l) == file.name)) {
                warn.push(format!(
                    "{} is not read, so the page and the rules in it do not count: page files end in .yaml. Rename it to {}.yaml",
                    file.name,
                    file.name.trim_end_matches(".yml")
                ));
            }
            out.pages.insert(file.name.clone(), Page { layout, view_model, file: file.data.clone() });
        }
        for entry in &routes.entries {
            if let Some(layout) = &entry.layout
                && !out.pages.contains_key(file_name(layout))
            {
                return Err(BuildError(format!("the route '{}' has the layout {layout}, and there is no such page", entry.route)));
            }
        }
        out.routes = routes;
        Ok(out)
    }

    pub fn pages(&self) -> impl Iterator<Item = (&str, &Page)> {
        self.pages.iter().map(|(name, page)| (name.as_str(), page))
    }

    /// The definition of a route: the one its entry names, or the file with the name of the route.
    pub fn page_of(&self, route: &str) -> Option<&Page> {
        let entry = self.routes.at(route).and_then(|m| m.entry.layout.as_deref());
        let path = norm(route);
        let by_name = || format!("{}.yaml", if path.is_empty() { "index" } else { path });
        self.pages.get(entry.map_or_else(by_name, |l| file_name(l).to_string()).as_str())
    }

    /// The title a definition gives to its page.
    pub fn title_of(&self, layout: Option<&str>) -> Option<String> {
        said(self.pages.get(file_name(layout?))?.file["title"].as_str()).map(String::from)
    }

    pub fn seen(&self, route: &str, who: Option<&Identity>) -> Asked<'_> {
        match self.page_of(route).filter(|p| !p.layout.is_null()) {
            Some(page) => self.seen_of(page, route, who),
            None => Asked::Nothing,
        }
    }

    /// Whether the catalogue says who may run some action a layout names.
    pub fn closes_actions(&self, layout: &Value) -> bool {
        let mut named = BTreeSet::new();
        action_ids(layout, &mut named);
        named.into_iter().any(|id| self.actions.get(id).is_some_and(|gates| !gates.is_empty()))
    }

    /// The page of a route as the caller sees it.
    pub fn seen_of<'s>(&'s self, page: &'s Page, route: &str, who: Option<&Identity>) -> Asked<'s> {
        let file = &page.file;
        if !shows(who, file) || !shows(who, &page.layout) {
            return Asked::Refused;
        }
        let shut = !file["layout"].is_null() && !(passes(who, file, "readOnlyUnless") && passes(who, file, "disabledUnless"));
        let mount = self.routes.mount_of(route).base;
        let mut caller = Caller { specs: self, who, mount: &mount, hidden: vec![], locked: vec![] };
        if shut {
            ids_in(&page.layout, &mut caller.locked);
        }
        let mut layout = caller.guard(&page.layout, shut);
        let (hidden, mut locked) = (std::mem::take(&mut caller.hidden), std::mem::take(&mut caller.locked));
        let triggers = caller.guard(&file["triggers"], false).as_array().cloned().unwrap_or_default();
        let declared = if file["actions"].is_null() { &page.layout["actions"] } else { &file["actions"] };
        let declared = declared.as_array().map_or(&[][..], Vec::as_slice);
        let id_of = |a: &Value| a["id"].as_str().unwrap_or_default().to_string();
        // An action the page declares is the page's, never the catalogue's.
        let mut named = BTreeSet::new();
        action_ids(&page.layout, &mut named);
        declared.iter().for_each(|a| action_ids(a, &mut named));
        let mut refused: Vec<String> = named
            .into_iter()
            .filter(|id| !declared.iter().any(|a| a["id"] == *id) && self.actions.get(*id).is_some_and(|gates| !holds_all(who, gates)))
            .map(String::from)
            .collect();
        let (open, closed): (Vec<&Value>, Vec<_>) = declared.iter().partition(|a| holds_all(who, &gates_of(a)));
        refused.extend(closed.into_iter().map(id_of));
        disable(&mut layout, &refused);
        let mut calls: Vec<_> =
            open.iter().filter_map(|a| Some(Declared { kind: "action", id: id_of(a), call: call_of(&a["restAction"]["source"])? })).collect();
        calls_in(&layout, &mut calls);
        locked.extend(hidden.iter().cloned());
        let actions = open.into_iter().cloned().collect();
        Asked::Page(Box::new(Seen { page: Some(page), layout, actions, triggers, hidden, locked, refused, calls }))
    }
}

/// The name of a file as a route writes it, from the folder.
pub fn file_name(written: &str) -> &str {
    written.trim().trim_start_matches("./").trim_start_matches('/')
}

/// The ids of a node and of what is in it.
fn ids_in(node: &Value, out: &mut Vec<String>) {
    match node {
        Value::Array(items) => items.iter().for_each(|n| ids_in(n, out)),
        Value::Object(members) => {
            out.extend(members.get("id").and_then(Value::as_str).map(String::from));
            members.values().for_each(|n| ids_in(n, out));
        }
        _ => {}
    }
}

/// The actions named in a tree.
pub fn action_ids<'v>(node: &'v Value, out: &mut BTreeSet<&'v str>) {
    match node {
        Value::Array(items) => items.iter().for_each(|n| action_ids(n, out)),
        Value::Object(members) => members.iter().for_each(|(name, value)| match value.as_str() {
            Some(id) if name.to_lowercase().ends_with("actionid") => drop(out.insert(id)),
            _ => action_ids(value, out),
        }),
        _ => {}
    }
}

fn disable(node: &mut Value, refused: &[String]) {
    match node {
        Value::Array(items) => items.iter_mut().for_each(|n| disable(n, refused)),
        Value::Object(members) => {
            let named = |m: &Json| m.get("actionId").and_then(Value::as_str).is_some_and(|id| refused.iter().any(|r| r == id));
            if members.get("type").is_some_and(|t| t == "Button") && named(members) {
                members.insert("disabled".into(), true.into());
            }
            members.values_mut().for_each(|n| disable(n, refused));
        }
        _ => {}
    }
}

/// The calls of the fields and of the lists.
fn calls_in(node: &Value, out: &mut Vec<Declared>) {
    match node {
        Value::Array(items) => items.iter().for_each(|n| calls_in(n, out)),
        Value::Object(members) => {
            let (kind, member, default) = match node["type"].as_str() {
                Some("FormField") => ("options", "optionsSource", None),
                Some("Listing") => ("rows", "rowsSource", Some("crud")),
                Some("Kanban") => ("rows", "rowsSource", Some("kanban")),
                _ => ("", "", None),
            };
            if let (Some(call), Some(id)) = (call_of(&node[member]), node["id"].as_str().or(default)) {
                out.push(Declared { kind, id: id.into(), call });
            }
            members.values().for_each(|n| calls_in(n, out));
        }
        _ => {}
    }
}

/// Who a definition is drawn for, and what that keeps from them.
struct Caller<'a> {
    specs: &'a Specs,
    who: Option<&'a Identity>,
    mount: &'a str,
    hidden: Vec<String>,
    locked: Vec<String>,
}

impl Caller<'_> {
    /// Not for the caller, or a link to where they may not go.
    fn hides(&self, node: &Value) -> bool {
        if !shows(self.who, node) {
            return true;
        }
        let Some(route) = node["route"].as_str().filter(|_| node["type"] == "RouteLink" && node["access"].is_null()) else { return false };
        let routes = &self.specs.routes;
        routes.refuses(self.who, route) || routes.refuses(self.who, &format!("{}/{route}", self.mount))
    }

    /// The node as the caller sees it: its access keys applied, and gone.
    fn guard(&mut self, node: &Value, read_only: bool) -> Value {
        match node {
            Value::Array(items) => {
                let mut out = vec![];
                for item in items {
                    if self.hides(item) {
                        ids_in(item, &mut self.hidden);
                        continue;
                    }
                    let kept = self.guard(item, read_only);
                    match kept {
                        Value::Array(nodes) if item.get(HELD).is_some() => out.extend(nodes),
                        kept if emptied(item, &kept) => {}
                        kept => out.push(kept),
                    }
                }
                out.into()
            }
            Value::Object(members) => {
                let shut = read_only || !passes(self.who, node, "readOnlyUnless");
                let disabled = !passes(self.who, node, "disabledUnless");
                if shut || disabled {
                    ids_in(node, &mut self.locked);
                }
                if let Some(nodes) = members.get(HELD) {
                    let mut kept = self.guard(nodes, shut || disabled);
                    for node in kept.as_array_mut().into_iter().flatten().filter_map(Value::as_object_mut).filter(|_| disabled) {
                        node.insert("disabled".into(), true.into());
                    }
                    return kept;
                }
                let mut out = Json::new();
                for (name, value) in members.iter().filter(|(name, _)| !super::access::KEYS.contains(&name.as_str())) {
                    if DATA.contains(&name.as_str()) {
                        out.insert(name.clone(), value.clone());
                        continue;
                    }
                    if self.hides(value) {
                        ids_in(value, &mut self.hidden);
                        continue;
                    }
                    let kept = match self.guard(value, shut || disabled) {
                        // A place for one component.
                        Value::Array(mut nodes) if value.get(HELD).is_some() && nodes.len() == 1 => nodes.remove(0),
                        kept => kept,
                    };
                    out.insert(name.clone(), kept);
                }
                if shut && (!read_only || node["type"] == "FormField" || members.contains_key("readOnly")) {
                    out.insert("readOnly".into(), true.into());
                }
                if disabled {
                    out.insert("disabled".into(), true.into());
                }
                out.into()
            }
            other => other.clone(),
        }
    }
}

/// A group of a menu that had entries and has none left.
fn emptied(before: &Value, after: &Value) -> bool {
    let entries = |v: &Value| if v["submenu"].is_null() { v["submenus"].as_array().map(Vec::len) } else { v["submenu"].as_array().map(Vec::len) };
    before["type"] == "Menu" && entries(before).is_some_and(|n| n > 0) && entries(after) == Some(0)
}
