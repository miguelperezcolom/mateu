//! A definition over a screen in code: it says how the screen is drawn, and the screen what it does.
//!
//! What the definition closes is of the screen, not of the drawing: it holds at whatever address, and by whatever
//! name, a request asks for the screen, and in the pages that show it inside.

use super::access::{DATA, KEYS};
use super::nodes;
use super::routes::{Entry, norm};
use super::sources::is_proxied;
use super::specs::{Asked, Declared, Page, Seen, Specs, action_ids, file_name};
use super::{Definitions, required};
use crate::component::Json;
use crate::core::access::{Kept, may_read, may_run, may_see};
use crate::core::build::said;
use crate::core::drawing::{Drawing, Held};
use crate::core::fields::NESTED_ACTION;
use crate::core::header::enablement;
use crate::core::naming::action_id;
use crate::core::reach::within;
use crate::core::registry::{Registry, normalize_route};
use crate::core::request::Exchange;
use crate::core::way::segments;
use crate::meta::{ActionMeta, FieldMeta, TypeMeta};
use crate::{BuildError, Model};
use serde_json::Value;

/// The ids of the browser, and of the parts of a page, that are no method.
const NO_METHOD: [&str; 6] = ["_", "search-", "code-", "codesearch-", "cancel", "back"];

/// A route that opens a screen in code, and the definition it is drawn by.
pub struct Over {
    route: String,
    pub screen: &'static TypeMeta,
    file: Option<String>,
    /// The definition keeps something from somebody.
    guards: bool,
}

/// The definition of the page being answered, as the caller sees it.
pub struct Authored {
    pub of: &'static TypeMeta,
    pub layout: Value,
    pub page_type: Option<String>,
    pub calls: Vec<Declared>,
    /// It asks before leaving what is not saved.
    pub asks_to_leave: bool,
}

/// The field an id names, in the page or in a form inside it: `supplier-name`.
fn field_of(page: &'static TypeMeta, id: &str) -> Option<&'static FieldMeta> {
    page.field(id).or_else(|| {
        let (form, rest) = id.split_once('-')?;
        field_of(page.field(form)?.nested()?, rest)
    })
}

fn action_of(page: &'static TypeMeta, id: &str) -> Option<&'static ActionMeta> {
    let (mut page, mut id) = (page, id);
    if let Some(nested) = id.strip_prefix(NESTED_ACTION) {
        id = nested;
        while page.action(id).is_none() {
            let (form, rest) = id.split_once('-')?;
            (page, id) = (page.field(form)?.nested()?, rest);
        }
    }
    if let Some(named) = id.strip_prefix("fieldaction-") {
        let buttons = page.fields.iter().flat_map(|f| f.field_action.iter().map(move |a| (f.id, action_id(&a.method))));
        let (_, method) = buttons.into_iter().find(|(field, method)| named == format!("{field}-{method}"))?;
        return page.action(&method);
    }
    page.action(id)
}

/// Calls `each` with every node of a definition; what is in its data is no node.
fn walk(node: &Value, each: &mut dyn FnMut(&Value)) {
    match node {
        Value::Array(items) => items.iter().for_each(|n| walk(n, each)),
        Value::Object(members) => {
            each(node);
            members.iter().filter(|(name, _)| !DATA.contains(&name.as_str())).for_each(|(_, n)| walk(n, each));
        }
        _ => {}
    }
}

fn has_keys(node: &Value) -> bool {
    let mut found = false;
    walk(node, &mut |n| found |= KEYS.iter().any(|key| n.get(*key).is_some()));
    found
}

/// Why a definition cannot be drawn over a screen, if it cannot.
fn problem(screen: &'static TypeMeta, page: &Page) -> Option<String> {
    let name = screen.name;
    let made = (screen.create)();
    let facets = made.facets();
    let is_form = screen.app.is_none() && !screen.is_list() && facets.wizard.is_none() && facets.collection.is_none() && facets.editable_view.is_none();
    if !is_form || made.hooks().component().is_some() {
        return Some(format!("{name} draws itself (an app, a list, a wizard, a collection, a record or a component of its own): only a form takes a layout"));
    }
    if !page.file["layoutDelta"].is_null() {
        return Some("'layoutDelta' is not supported in Rust yet: write the whole layout".into());
    }
    if page.layout.is_null() {
        return Some("it has a viewModel and no layout: bind the screen in routes.yaml".into());
    }
    if page.layout["type"] == "AppShell" {
        return Some("an AppShell has no viewModel".into());
    }
    if [&page.file, &page.layout].iter().any(|n| n["triggers"].as_array().is_some_and(|t| !t.is_empty())) {
        return Some(format!("its triggers would not run: write them in {name}"));
    }
    let declared = if page.file["actions"].is_null() { &page.layout["actions"] } else { &page.file["actions"] };
    for action in declared.as_array().into_iter().flatten() {
        let id = action["id"].as_str().unwrap_or_default();
        if action_of(screen, id).is_none() {
            return Some(format!("the action '{id}' is not one of {name}, which is what runs"));
        }
        if let Some(extra) = action.as_object().and_then(|a| a.keys().find(|k| *k != "id" && !KEYS.contains(&k.as_str()))) {
            return Some(format!("the action '{id}' is a method of {name}: here it only takes who may run it, not '{extra}'"));
        }
    }
    let mut named = Default::default();
    action_ids(&page.layout, &mut named);
    if let Some(id) = named.into_iter().find(|id| action_of(screen, id).is_none() && !NO_METHOD.iter().any(|n| id.starts_with(n))) {
        return Some(format!("the action '{id}' is not one of {name}"));
    }
    let mut unknown = None;
    walk(&page.layout, &mut |node| {
        let id = node["id"].as_str().unwrap_or_default();
        if node["type"] == "FormField" && unknown.is_none() && field_of(screen, id).is_none() {
            unknown = Some(format!("the field '{id}' is not one of {name}: what is written in it would be lost"));
        }
    });
    unknown
}

/// The routes that open a screen in code, once the definitions that name one have their route too.
pub fn read(specs: &mut Specs, registry: &Registry) -> Result<Vec<Over>, BuildError> {
    let known = |name: Option<&str>| name.and_then(|n| registry.by_name(n));
    for entry in &mut specs.routes.entries {
        let by_name = || Some(format!("{}.yaml", if entry.route.is_empty() { "index" } else { &entry.route }));
        let Some(page) = entry.layout.clone().or_else(by_name).filter(|file| specs.pages.contains_key(file_name(file))) else { continue };
        let of_the_page = specs.pages[file_name(&page)].view_model.clone().filter(|v| known(Some(v)).is_some());
        match (&entry.view_model, &of_the_page) {
            (Some(one), Some(other)) if one != other => {
                return Err(BuildError(format!("the route '{}' opens {one}, and its layout {page} is of {other}", entry.route)));
            }
            (None, None) => continue,
            (None, _) => entry.view_model = of_the_page,
            _ => {}
        }
        entry.layout = Some(page);
    }
    // A file opens its screen at the route it has the name of.
    let mut files = vec![];
    for (name, page) in specs.pages() {
        let route = name.rsplit_once('.').map_or(name, |(route, _)| route);
        let route = if route == "index" { "" } else { route };
        let of_a_screen = known(page.view_model.as_deref());
        let there = registry.pages().find(|p| p.route.as_deref().is_some_and(|at| normalize_route(at) == route));
        if let Some(screen) = there.filter(|s| !of_a_screen.is_some_and(|of| of.is(s))) {
            return Err(BuildError(format!(
                "{name}: the screen in code {0} has the route /{route}: write viewModel: {0} in the file to draw it that way, or give the file another name",
                screen.name
            )));
        }
        if of_a_screen.is_none() && !page.file["layoutDelta"].is_null() {
            return Err(BuildError(format!("{name}: 'layoutDelta' is not supported in Rust yet: write the whole layout")));
        }
        if of_a_screen.is_some() && !specs.routes.entries.iter().any(|e| e.route == route) {
            let gates = specs.routes.levels(route).into_iter().flat_map(|l| l.of.gates.clone()).collect();
            files.push(Entry { route: route.into(), layout: Some(name.into()), view_model: page.view_model.clone(), gates, ..Entry::default() });
        }
    }
    specs.routes.entries.extend(files);
    let mut out = vec![];
    for entry in &specs.routes.entries {
        let Some(screen) = known(entry.view_model.as_deref()) else { continue };
        let file = entry.layout.as_deref().map(|l| file_name(l).to_string());
        let page = file.as_ref().map(|f| &specs.pages[f]);
        if let Some((why, file)) = page.and_then(|p| problem(screen, p)).zip(file.as_ref()) {
            return Err(BuildError(format!("{file}, over the screen {}: {why}", screen.name)));
        }
        let guards = page.is_some_and(|p| has_keys(&p.file) || has_keys(&p.layout) || specs.closes_actions(&p.layout));
        out.push(Over { route: entry.route.clone(), screen, file, guards });
    }
    Ok(out)
}

impl Definitions {
    /// The route of a request, when it is one that opens the screen: with others, it is the one that says.
    fn at_its_own<'o>(&'o self, screen: &TypeMeta, registry: &Registry, path: &str) -> Option<&'o Over> {
        let depth = |route: &str| within(route, path).map(|at| segments(at).len());
        let own = self.over.iter().filter(|o| o.screen.is(screen)).filter_map(|o| Some((depth(&o.route)?, o))).max_by_key(|(depth, _)| *depth);
        let others = self.specs.routes.entries.iter().filter(|e| e.view_model.as_deref() != Some(screen.name)).map(|e| e.route.as_str());
        let in_code = registry.pages().filter_map(|p| p.route.as_deref().map(normalize_route));
        let deepest = others.chain(in_code).filter_map(depth).max().unwrap_or(0);
        own.filter(|(depth, _)| *depth >= deepest).map(|(_, over)| over)
    }
}

/// What the definitions over the screens keep from the caller, and the one that draws the page of the route.
pub fn kept(exchange: Exchange<'_>) -> Kept {
    let (definitions, registry) = (exchange.mateu.definitions(), exchange.mateu.registry());
    let (mut out, mut done) = (Kept::default(), vec![]);
    let (who, path) = (exchange.request.identity.as_ref(), norm(&exchange.rq.route));
    for screen in definitions.over.iter().filter(|o| o.file.is_some()).map(|o| o.screen) {
        if done.iter().any(|d: &&TypeMeta| d.is(screen)) {
            continue;
        }
        done.push(screen);
        let here = definitions.at_its_own(screen, registry, path);
        let those = definitions.over.iter().filter(|o| match here {
            Some(here) => std::ptr::eq(*o, here),
            None => o.screen.is(screen) && o.guards,
        });
        for over in those {
            let Some(page) = over.file.as_ref().map(|f| &definitions.specs.pages[f]) else { continue };
            let seen = match definitions.specs.seen_of(page, &over.route, who) {
                Asked::Page(seen) => seen,
                _ => {
                    out.pages.push(screen);
                    continue;
                }
            };
            out.hidden.extend(seen.hidden.iter().filter_map(|id| field_of(screen, id)));
            out.locked.extend(seen.locked.iter().filter_map(|id| field_of(screen, id)));
            out.actions.extend(seen.refused.iter().filter_map(|id| action_of(screen, id)));
            let is_named = exchange.rq.server_side_type.as_deref() == Some(screen.name);
            if here.is_some() && (is_named || exchange.rq.server_side_type.is_none()) {
                out.layout = Some(authored(exchange, screen, page, *seen));
            }
        }
    }
    out
}

fn authored(exchange: Exchange<'_>, of: &'static TypeMeta, page: &Page, mut seen: Seen<'_>) -> Authored {
    seen.each_text(&mut |text| exchange.mateu.interpolate(text, exchange.request));
    let says = if seen.layout["confirmOnNavigationIfDirty"].is_null() { &page.file } else { &seen.layout };
    Authored {
        of,
        page_type: said(page.file["pageType"].as_str()).map(String::from),
        asks_to_leave: says["confirmOnNavigationIfDirty"] == true,
        calls: seen.calls,
        layout: seen.layout,
    }
}

impl Authored {
    /// The method ids it names.
    pub fn action_ids(&self) -> Vec<String> {
        let mut named = Default::default();
        action_ids(&self.layout, &mut named);
        named.into_iter().map(String::from).collect()
    }

    /// What its button says of when an action can be run.
    pub fn enablement(&self, id: &str) -> Option<(String, Option<String>)> {
        let mut found = None;
        walk(&self.layout, &mut |node| {
            if found.is_none()
                && node["type"] == "Button"
                && node["actionId"] == id
                && let Some(when) = said(node["enabledWhen"].as_str())
            {
                found = Some((when.to_string(), node["disabledReason"].as_str().map(String::from)));
            }
        });
        found
    }

    /// What the browser checks because the definition asks for it, besides what the screen does.
    pub fn validations(&self, of_the_screen: &mut Vec<Value>) {
        let mut own = vec![];
        required(&self.layout, &mut own);
        own.retain(|v| !of_the_screen.iter().any(|o| o["fieldId"] == v["fieldId"] && o["condition"] == v["condition"]));
        of_the_screen.extend(own);
    }

    pub fn calls_the_server(&self, specs: &Specs) -> bool {
        self.calls.iter().any(|d| is_proxied(&specs.sources.resolve(&d.call)))
    }
}

impl<'a> Drawing<'a> {
    /// The definition that draws a page; a page inside another one is drawn by the code.
    pub fn authored_for(&self, page: &dyn Model) -> Option<&'a Authored> {
        self.kept.layout.as_ref().filter(|l| l.of.is(page.meta()) && self.owners.len() == 1 && self.prefix.is_empty() && !self.island)
    }

    pub fn is_authored(&self, page: &dyn Model) -> bool {
        !self.island && self.kept.layout.as_ref().is_some_and(|l| l.of.is(page.meta()))
    }

    /// The definition as components, with what the code says of who sees, changes and runs each thing in it.
    pub fn drawn_by(&self, authored: &Authored, page: &dyn Model) -> Value {
        let mut layout = authored.layout.clone();
        self.fit(page, &mut layout);
        nodes::painted(self.authored(&layout))
    }

    /// Whether the node stays.
    fn fit(&self, page: &dyn Model, node: &mut Value) -> bool {
        match node {
            Value::Array(items) => items.retain_mut(|n| self.fit(page, n)),
            Value::Object(members) => {
                let text = |m: &Json, name: &str| m.get(name).and_then(Value::as_str).map(String::from);
                let kind = text(members, "type").unwrap_or_default();
                if let Some(id) = text(members, "id").filter(|_| kind == "FormField") {
                    match self.stands(page, &id) {
                        None => return false,
                        Some((shut, must)) => {
                            if shut {
                                members.insert("readOnly".into(), true.into());
                            }
                            if must && members.get("required").is_none_or(Value::is_null) {
                                members.insert("required".into(), true.into());
                            }
                        }
                    }
                }
                if let Some(id) = text(members, "actionId").filter(|_| kind == "Button")
                    && let Some(action) = action_of(page.meta(), &id)
                {
                    let hooks = page.hooks();
                    if !may_see(self.who(), action) || hooks.is_hidden(action.id) {
                        return false;
                    }
                    if !may_run(self.who(), action) || hooks.is_disabled(action.id) {
                        members.insert("disabled".into(), true.into());
                    }
                    let when = enablement(action);
                    if let Some(condition) = when.enabled_when.filter(|_| members.get("enabledWhen").is_none_or(Value::is_null)) {
                        members.insert("enabledWhen".into(), condition.into());
                        members.insert("disabledReason".into(), when.disabled_reason.into());
                    }
                }
                members.retain(|name, value| DATA.contains(&name.as_str()) || self.fit(page, value));
            }
            _ => {}
        }
        true
    }

    /// Of a field, whether the caller cannot change it and whether it must be filled. `None`: they do not see it.
    fn stands(&self, page: &dyn Model, id: &str) -> Option<(bool, bool)> {
        if let Some(field) = page.meta().field(id) {
            let seen = may_read(self.who(), field) && !page.hooks().is_hidden(field.id) && !field.always_hidden();
            return seen.then(|| (self.shut(page, field), field.required));
        }
        let (form, rest) = id.split_once('-')?;
        let field = page.meta().field(form)?;
        let (shut, _) = self.stands(page, form)?;
        let nested = self.nested_value(page, field)?;
        let nested: &dyn Model = match &nested {
            Held::There(model) => *model,
            Held::New(model) => &**model,
        };
        self.stands(nested, rest).map(|(inside, must)| (shut || inside, must))
    }
}
