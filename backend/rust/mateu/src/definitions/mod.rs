//! Pages, routes, menus and data sources written in YAML, and the pages composed from what their fields are.
//!
//! The files are read once, when the application is built: one that cannot be read, or says something that would be
//! ignored, stops it there, because what it says may be who can open a page.

mod access;
mod archetypes;
mod files;
mod header;
mod nodes;
mod over;
mod proxy;
mod routes;
mod shell;
mod sources;
mod specs;
mod steps;
mod templates;
mod translations;
pub(crate) mod url;
pub(crate) use translations::names_a_text;
pub(crate) use url::encoded;

pub(crate) use archetypes::composed;
use over::Over;
pub(crate) use over::{Authored, kept};
pub(crate) use proxy::Fetcher;
pub use proxy::{Fetch, Fetched, Fetching};
pub(crate) use sources::{call_of, for_the_client, is_proxied};

use crate::BuildError;
use crate::Model;
use crate::component::Json;
use crate::core::access::{ensure_may_open, ensure_may_run, may_read};
use crate::core::build::{obj, on, said};
use crate::core::confirmed::policy_of;
use crate::core::drawing::Drawing;
use crate::core::increment::Increment;
use crate::core::naming::humanize_constant;
use crate::core::registry::{Registry, normalize_route};
use crate::core::request::{Answer, Exchange, Rq};
use crate::core::validation::required_condition;
use crate::core::way::{filled, text_of};
use crate::effect::{ActionError, Forbidden};
use crate::meta::{ActionMeta, FieldMeta, TypeMeta};
use proxy::{Proxy, data};
pub(crate) use routes::Entry;
use routes::{Match, norm};
use serde_json::{Value, json};
use sources::{Sources, keep_secrets, named_in};
use specs::{Asked, Seen, Specs};
use std::collections::BTreeSet;
use std::path::PathBuf;
use std::sync::Arc;

pub(crate) const REST_FETCH: &str = "__restfetch__";
const APP_SOURCE: &str = "_appsource";
/// What the parameters of a call say of the call, not of the page.
const OF_THE_CALL: [&str; 3] = ["_sourceKind", "_sourceId", "_forEachSelectedRow"];

type Secrets = dyn Fn(&str) -> Option<String> + Send + Sync;

/// Where the definitions are and what their calls need.
#[derive(Default)]
pub(crate) struct Options {
    pub folder: Option<PathBuf>,
    pub environment: Option<String>,
    pub self_base_url: Option<String>,
    pub secrets: Option<Box<Secrets>>,
    pub fetcher: Option<Arc<Fetcher>>,
    /// The entries of the catalogue written in code.
    pub sources: Vec<crate::rest::RestSource>,
}

pub(crate) struct Definitions {
    pub specs: Specs,
    over: Vec<Over>,
    options: Arc<Options>,
    pub folder: Option<PathBuf>,
    self_base_url: Option<String>,
    fetcher: Option<Arc<Fetcher>>,
}

impl Definitions {
    pub fn load(options: Arc<Options>, registry: &Registry, log: &(dyn Fn(&str) + Send + Sync)) -> Result<Self, BuildError> {
        let env = |name: &str| std::env::var(name).ok().filter(|v| !v.trim().is_empty());
        let folder = options.folder.clone().or_else(|| env("MATEU_SPECS_DIR").map(PathBuf::from));
        let environment = options.environment.clone().or_else(|| env("MATEU_ENVIRONMENT"));
        let mut warnings = vec![];
        let specs = folder.as_ref().map(|f| Specs::load(f, environment.as_deref(), &options.sources, env("MATEU_I18N_FALLBACK"), &mut warnings)).transpose()?;
        let mut specs = match specs {
            Some(specs) => specs,
            None => {
                let mut specs = Specs::default();
                specs.sources = Sources::read(&[], None, &options.sources, &mut warnings)?;
                specs
            }
        };
        let over = over::read(&mut specs, registry)?;
        if options.fetcher.is_none() && specs.sources.has_proxied() {
            warnings.push("some sources are called by the server (proxy: true) and nothing makes the calls: set MateuBuilder::fetcher".into());
        }
        warnings.iter().for_each(|w| log(w));
        Ok(Self {
            specs,
            over,
            folder,
            self_base_url: options.self_base_url.clone().or_else(|| env("MATEU_SELF_BASE_URL")),
            fetcher: options.fetcher.clone(),
            options,
        })
    }

    /// The same ones as their files are now.
    pub fn read_again(&self, registry: &Registry, log: &(dyn Fn(&str) + Send + Sync)) -> Result<Self, BuildError> {
        let again = Self::load(self.options.clone(), registry, log)?;
        again.ensure_can_wait(registry)?;
        Ok(again)
    }

    /// A call the browser makes itself cannot wait until the user confirms who they are.
    pub fn ensure_can_wait(&self, registry: &Registry) -> Result<(), BuildError> {
        let by_the_server = |call: &Json| is_proxied(&self.specs.sources.resolve(call));
        for page in registry.types() {
            let of_buttons = page.actions.iter().filter_map(|a| Some((a.id.to_string(), a.rest_action.as_ref()?.call().wire("POST"))));
            let said = crate::core::view::calls_of(&*(page.create)()).into_iter().filter(|(kind, _, _)| *kind == "action");
            let mut calls = of_buttons.chain(said.map(|(_, id, call)| (id.to_string(), call)));
            if let Some((id, _)) = calls.find(|(id, call)| policy_of(page, &[id]).is_some() && !by_the_server(call)) {
                return Err(BuildError(format!(
                    "{}.{id}: step_up is of a call of the server, and the browser makes this one: say `proxy` in it or in its source",
                    page.name
                )));
            }
        }
        Ok(())
    }

    fn secret(&self, name: &str) -> Option<String> {
        let of_the_environment = || {
            let name = if name.starts_with("MATEU_SECRET_") { name.into() } else { format!("MATEU_SECRET_{name}") };
            std::env::var(name).ok()
        };
        self.options.secrets.as_ref().and_then(|secrets| secrets(name)).or_else(of_the_environment)
    }
}

fn denied(what: &str) -> ActionError {
    Forbidden(what.into()).into()
}

/// What the routes say before anything else is asked: whether the caller may come in, and the screen in code a route
/// opens, with what it starts with.
pub(crate) fn routed(exchange: Exchange<'_>) -> Result<Option<Rq>, ActionError> {
    let (rq, registry) = (exchange.rq, exchange.mateu.registry());
    let (who, routes) = (exchange.request.identity.as_ref(), &exchange.mateu.definitions().specs.routes);
    if routes.entries.is_empty() {
        return Ok(None);
    }
    let absolute = rq.consumed_route.as_deref().and_then(|c| routes.under_mount(&rq.route, c));
    let route = absolute.as_deref().unwrap_or(&rq.route);
    if routes.refuses(who, route) || routes.refuses_file(who, route) {
        return Err(denied("route refused by routes.yaml"));
    }
    let at = routes.at(route);
    let wanted = rq.server_side_type.as_deref().and_then(|t| registry.by_name(t));
    let bound = at.as_ref().and_then(|m| registry.by_name(m.entry.view_model.as_deref()?));
    let Some(page) = bound.filter(|page| wanted.is_none_or(|w| w.is(page))) else {
        return Ok(absolute.map(|route| Rq { route, ..rq.clone() }));
    };
    let mut out = Rq { route: route.into(), server_side_type: Some(page.name.into()), ..rq.clone() };
    if let Some(at) = at {
        out.component_state = at.state(&out.component_state);
    }
    Ok(Some(out))
}

/// Asked after the lists and before the pages in code.
pub(crate) async fn before(exchange: Exchange<'_>) -> Answer {
    let rq = exchange.rq;
    match rq.action_id.as_str() {
        REST_FETCH => return rest_fetch(exchange).await.map(Some),
        APP_SOURCE => return app_source(exchange).await.map(Some),
        _ => {}
    }
    let in_code = rq.server_side_type.as_deref().and_then(|t| exchange.mateu.registry().by_name(t));
    if in_code.is_some() || exchange.mateu.registry().at(&rq.route).is_some() {
        return Ok(None);
    }
    if let Some(answer) = exchange.shell_around()? {
        return Ok(Some(answer));
    }
    exchange.definition()
}

/// What every answer carries of the definitions: the sources it names.
pub(crate) fn finished(exchange: Exchange<'_>, mut answer: Increment) -> Increment {
    let specs = &exchange.mateu.definitions().specs;
    // Whatever part of a screen carries a call, and whether the call or the catalogue says who makes it.
    let of_the_commands = answer.commands.iter_mut().filter_map(|c| c.get_mut("data"));
    answer.fragments.iter_mut().chain(of_the_commands).for_each(|part| keep_secrets(part, &specs.sources));
    // The shell carries all the sources: this is for a page with no shell around.
    let (mut refs, mut carried) = (BTreeSet::new(), specs.sources.is_empty());
    if !carried {
        answer.fragments.iter().for_each(|f| named_in(f, &mut refs, &mut carried));
    }
    if !carried && !refs.is_empty() {
        answer.rest_sources = specs.sources.wire(Some(&refs));
    }
    answer
}

impl<'a> Exchange<'a> {
    fn seen(&self, route: &str) -> Result<Option<Box<Seen<'a>>>, ActionError> {
        match self.mateu.definitions().specs.seen(route, self.request.identity.as_ref()) {
            Asked::Nothing => Ok(None),
            Asked::Refused => Err(denied("the definition of the route is not for the caller")),
            Asked::Page(mut page) => {
                // Who may see what is decided by now: a text of a language does not change it.
                page.each_text(&mut |text| self.mateu.interpolate(text, self.request));
                Ok(Some(page))
            }
        }
    }

    /// The application in YAML the request is of: where it is, and what it says. It is at the base of its interface, or
    /// at the route itself when no interface is declared there.
    pub(crate) fn authored_app(&self) -> Result<Option<(String, Value)>, ActionError> {
        let routes = &self.mateu.definitions().specs.routes;
        for at in [routes.mount_of(&self.rq.route).base, norm(&self.rq.route).to_string()] {
            if routes.refuses(self.request.identity.as_ref(), &at) {
                return Err(denied("route refused by routes.yaml"));
            }
            if let Some(shell) = self.seen(&at)?.filter(|s| s.layout["type"] == "AppShell") {
                return Ok(Some((at, shell.layout.clone())));
            }
        }
        Ok(None)
    }

    /// A page of an application written in YAML, asked for from outside it: the shell answers, open on that page.
    fn shell_around(&self) -> Answer {
        let rq = self.rq;
        let terminal = ["_no_home_route", "_page"].iter().any(|t| rq.route.trim_end_matches('/').ends_with(t));
        if !rq.is_load() || rq.server_side_type.is_some() || rq.consumed_route.as_deref() != Some("_empty") || terminal {
            return Ok(None);
        }
        let mount = self.mateu.definitions().specs.routes.mount_of(&rq.route);
        let inside = normalize_route(norm(&rq.route)).strip_prefix(&mount.base).unwrap_or_default().trim_matches('/');
        if inside.is_empty() {
            return Ok(None);
        }
        let root = self.seen(&mount.base)?.filter(|p| p.layout["type"] == "AppShell");
        Ok(root.map(|shell| self.authored_shell(&shell.layout, Some(&format!("/{inside}")))))
    }

    fn authored_shell(&self, shell: &Value, start: Option<&str>) -> Increment {
        let mount = self.mateu.definitions().specs.routes.mount_of(&self.rq.route);
        let mut component = self.drawing().authored_shell(shell, &mount, start);
        if shell::goes_back(shell)
            && let Some((route, label)) = self.mateu.registry().above(&format!("/{}", mount.base))
        {
            component["metadata"]["backRoute"] = route.into();
            component["metadata"]["backLabel"] = label.into();
        }
        Increment::fragment(json!({"targetComponentId": self.rq.initiator, "component": component, "action": "Replace"}))
    }

    /// A page that is only its definition.
    fn definition(&self) -> Answer {
        let rq = self.rq;
        let definitions = self.mateu.definitions();
        let Some(seen) = self.seen(&rq.route)? else { return Ok(None) };
        if seen.layout["type"] == "AppShell" {
            return Ok(Some(self.authored_shell(&seen.layout, None)));
        }
        let file = seen.page.map_or(&Value::Null, |p| &p.file);
        let at = definitions.specs.routes.at(&rq.route);
        let entry = at.as_ref().map(|m| m.entry);
        let shown = |state: Json| -> Json { state.into_iter().filter(|(k, _)| !seen.hidden.contains(k)).collect() };
        let client = shown(rq.component_state.clone());
        let drawing = self.drawing();
        let mut actions: Vec<Value> = seen.actions.iter().map(|a| nodes::action(&drawing, a)).collect();
        if seen.calls.iter().any(|d| is_proxied(&definitions.specs.sources.resolve(&d.call))) {
            actions.push(json!({"id": REST_FETCH, "validationRequired": false}));
        }
        let seeds = entry.is_some_and(|e| e.data.is_some() || e.more || !(e.state.is_empty() && e.defaults.is_empty() && e.fixed.is_empty()));
        let query = query_of(&rq.route);
        let page_type = said(file["pageType"].as_str());
        let wraps = seeds || !query.is_empty() || page_type.is_some() || !actions.is_empty() || !seen.triggers.is_empty();
        let state = match &at {
            Some(at) if wraps => shown(at.state(&query.into_iter().filter(|(k, _)| !at.params.contains_key(k)).chain(client).collect())),
            _ => client,
        };
        let title = self.window_title(&seen.layout, &state, entry);
        let mut component = nodes::painted(drawing.authored(&seen.layout));
        if wraps {
            let id: String = norm(&rq.route).chars().map(|c| if c.is_ascii_alphanumeric() || c == '-' { c } else { '_' }).collect();
            let whole = seen.layout["type"] == "Form" && seen.layout["template"]["type"] == "MessagePage";
            let dirty = if seen.layout["confirmOnNavigationIfDirty"].is_null() { file } else { &seen.layout };
            let mut validations = vec![];
            required(&seen.layout, &mut validations);
            component = obj(json!({
                "type": "ServerSide", "id": format!("page_{id}"), "serverSideType": "", "route": rq.consumed_route.as_deref().unwrap_or("_empty"),
                "pageWidth": whole.then_some("edgeToEdge"), "children": [component], "initialData": state,
                "pageType": page_type.unwrap_or_else(|| templates::page_type(&seen.layout)), "actions": actions,
                "triggers": seen.triggers.iter().map(nodes::trigger).collect::<Vec<_>>(), "style": "max-width:900px;margin: auto;",
                "validations": validations, "confirmOnNavigationIfDirty": on(dirty["confirmOnNavigationIfDirty"] == true),
            }))
            .into();
        }
        let mut out = Increment::fragment(json!({
            "targetComponentId": rq.initiator, "component": component, "state": (wraps && !state.is_empty()).then_some(state), "action": "Replace",
        }));
        out.commands.push(json!({"targetComponentId": rq.initiator, "type": "SetWindowTitle", "data": title}));
        Ok(Some(out))
    }

    fn window_title(&self, layout: &Value, state: &Json, entry: Option<&Entry>) -> String {
        let route = &self.rq.route;
        let params = self.mateu.definitions().specs.routes.params(route);
        let value = |name: &str| match name.strip_prefix("route.") {
            Some(name) => params.get(name).map(text_of),
            None => state.get(name.strip_prefix("state.").unwrap_or(name)).map(text_of),
        };
        if let Some(title) = said(layout["title"].as_str()).and_then(|t| filled(t, value)) {
            return title;
        }
        let route = entry.map_or(route.as_str(), |e| &e.route);
        let named = |s: &&str| !s.trim().is_empty() && !s.starts_with([':', '{']) && !s.chars().all(|c| c.is_ascii_digit());
        norm(route).split('/').rev().find(named).map_or_else(|| route.into(), humanize_constant)
    }
}

/// The parameters of the address after its `?`.
pub(crate) fn query_of(route: &str) -> Json {
    let decoded = |text: &str| crate::core::registry::decoded(&text.replace('+', " "));
    let pairs = route.split_once('?').map(|(_, q)| q).unwrap_or_default().split('&').filter(|p| !p.is_empty());
    pairs.map(|p| p.split_once('=').unwrap_or((p, ""))).map(|(name, value)| (decoded(name), decoded(value).into())).collect()
}

/// What the browser checks of the fields that must be filled.
fn required(node: &Value, out: &mut Vec<Value>) {
    match node {
        Value::Array(items) => items.iter().for_each(|n| required(n, out)),
        Value::Object(members) => {
            if let Some(id) = node["id"].as_str().filter(|_| node["type"] == "FormField" && node["required"] == true) {
                out.push(json!({"condition": required_condition(&format!("state['{id}']")), "fieldId": id, "message": "Cannot be empty"}));
            }
            members.values().for_each(|n| required(n, out));
        }
        _ => {}
    }
}

fn proxied<'c>(exchange: &Exchange<'_>, call: &'c Json, name: &str) -> Result<&'c Json, ActionError> {
    if !is_proxied(call) {
        return Err(denied(&format!("{name} is not a call of the server")));
    }
    if let Some(asked) = call.get("stepUp") {
        exchange.hold(&sources::step_up_of(asked))?;
    }
    Ok(call)
}

/// The call of a page the server makes. The request only says which one.
async fn rest_fetch(exchange: Exchange<'_>) -> Result<Increment, ActionError> {
    let (rq, definitions) = (exchange.rq, exchange.mateu.definitions());
    let (kind, id) = (rq.parameter("_sourceKind").unwrap_or_default(), rq.parameter("_sourceId").unwrap_or_default());
    let name = format!("{kind}/{id}");
    let nothing = || data("_restfetch", json!({}));
    let at = definitions.specs.routes.at(&rq.route);
    let in_code = exchange.mateu.registry().resolve(rq.server_side_type.as_deref(), &rq.route).or_else(|| exchange.routed());
    let mut said_by_the_page = at.as_ref().map(|m| m.entry.fixed.clone()).unwrap_or_default();
    let mut each_row = false;
    // The type whose button it is, and the names of it.
    let (mut owner, mut names) = (in_code, vec![id]);
    let call = if let Some(page) = in_code {
        let own = exchange.kept.layout.as_ref().filter(|l| l.of.is(page));
        match own.and_then(|l| l.calls.iter().find(|d| d.kind == kind && d.id == id)) {
            Some(declared) => {
                ensure_may_open(exchange.who(), page)?;
                if page.field(id).is_some_and(|f| kind == "options" && !may_read(exchange.who(), f)) {
                    return Err(denied(&format!("field {id} denied")));
                }
                Some(declared.call.clone())
            }
            None if kind == "action" => {
                ensure_may_open(exchange.who(), page)?;
                let pressed = Rq { action_id: id.into(), ..rq.clone() };
                let found = Exchange { rq: &pressed, ..exchange }.call_of_a_button(page)?;
                each_row = found.is_some_and(|(_, _, call)| call.for_each_selected_row);
                match found {
                    Some((of, action, call)) => {
                        owner = Some(of);
                        names.push(action.id);
                        Some(call.call().wire("POST"))
                    }
                    None => said_in_code(exchange, page, kind, id)?,
                }
            }
            None => match options_of(exchange, page, kind, id)? {
                Some(call) => Some(call),
                None => said_in_code(exchange, page, kind, id)?.or_else(|| call_of(at.as_ref().filter(|_| kind == "data")?.entry.data.as_ref()?)),
            },
        }
    } else if let Some(seen) = exchange.seen(&rq.route)?.filter(|_| kind != "data") {
        let seeds = at.as_ref().map(|m: &Match<'_>| m.state(&Json::new())).unwrap_or_default();
        for field in &seen.locked {
            said_by_the_page.insert(field.clone(), seeds.get(field).cloned().unwrap_or_default());
        }
        let action = seen.actions.iter().find(|a| a["id"] == id).filter(|_| kind == "action");
        each_row = action.is_some_and(|a| a["restAction"]["forEachSelectedRow"] == true);
        seen.calls.iter().find(|d| d.kind == kind && d.id == id).map(|d| d.call.clone())
    } else {
        at.as_ref().filter(|_| kind == "data").and_then(|m| call_of(m.entry.data.as_ref()?))
    };
    let Some(call) = call.map(|c| definitions.specs.sources.resolve(&c)) else {
        exchange.mateu.log(&format!("The page declares no call {name}: one in a part written in code is also said in Page::rest_calls"));
        // Nothing was done: a button cannot say that it was.
        return Ok(if kind == "action" && in_code.is_some() {
            data("_restfetchError", json!({"status": 404, "message": "The page declares no such call"}))
        } else {
            nothing()
        });
    };
    let call = proxied(&exchange, &call, &name)?;
    let mut state = asked_with(rq);
    if let Some(page) = in_code {
        let mut drawing = exchange.drawing();
        let made = exchange.made(page, &mut drawing)?;
        state = drawing.asked_with(&*made.page, state);
    }
    // What the page fixes, or keeps the caller from changing, is what the page says: not what the browser does.
    let over = |state: &Json, row: &Json| {
        let mut out = state.clone();
        out.extend(row.clone());
        out.extend(said_by_the_page.clone());
        out
    };
    if kind == "action" {
        exchange.about_to_run(owner, &names).await?;
    }
    let proxy = Proxy { mateu: exchange.mateu, route: at.map(|m| m.params).unwrap_or_default() };
    let asked = match rq.parameters.get("_forEachSelectedRow") {
        Some(Value::String(text)) => text.eq_ignore_ascii_case("true"),
        other => other == Some(&Value::Bool(true)),
    };
    if asked && each_row {
        let rows = state.get("crud_selected_items").and_then(Value::as_array).cloned().unwrap_or_default();
        let states = rows.iter().map(|row| over(&state, row.as_object().unwrap_or(&Json::new())));
        return Ok(each_done(exchange, proxy.for_each(call, states).await));
    }
    Ok(not_done(exchange, proxy.answer(call, &over(&state, &Json::new())).await))
}

/// A call that failed can be made again with the same key.
pub(crate) fn not_done(exchange: Exchange<'_>, answer: Increment) -> Increment {
    if answer.app_data.as_ref().is_some_and(|data| data.contains_key("_restfetchError")) {
        exchange.once.failed();
    }
    answer
}

/// What was done for some of the rows is not done again.
fn each_done(exchange: Exchange<'_>, (answer, nothing_done): (Increment, bool)) -> Increment {
    if nothing_done {
        exchange.once.failed();
    }
    answer
}

/// A call a screen in code makes that is not of one of its fields nor of a button: never what the browser says of it.
fn said_in_code(exchange: Exchange<'_>, page: &TypeMeta, kind: &str, id: &str) -> Result<Option<Json>, ActionError> {
    let calls = crate::core::view::calls_of(&*(page.create)());
    let of_the_kind = || calls.iter().filter(|(of, _, _)| *of == kind);
    // A page has one source of rows and one of data, whatever its name.
    let only = || of_the_kind().next().filter(|_| kind == "rows" || kind == "data");
    if page.field(id).is_some_and(|f| kind == "options" && !may_read(exchange.who(), f)) {
        return Err(denied(&format!("field {id} denied")));
    }
    if let Some(action) = page.action(id).filter(|_| kind == "action") {
        ensure_may_run(exchange.who(), action)?;
    }
    Ok(of_the_kind().find(|(_, of, _)| of == id).or_else(only).map(|(_, _, call)| call.clone()))
}

/// What a list in code asks another server, for whoever has the list: its rows, or what one of its buttons does. `None`:
/// it is neither. `selected`: the rows the button is for.
pub(crate) async fn of_a_list(
    exchange: Exchange<'_>,
    call: Json,
    each_row: bool,
    state: Json,
    route: Json,
    runs: Option<(&TypeMeta, &ActionMeta)>,
) -> Result<Increment, ActionError> {
    let call = exchange.mateu.definitions().specs.sources.resolve(&call);
    let call = proxied(&exchange, &call, "a list")?;
    if let Some((owner, action)) = runs {
        exchange.about_to_run(Some(owner), &[action.id]).await?;
    }
    let proxy = Proxy { mateu: exchange.mateu, route };
    if !each_row {
        return Ok(not_done(exchange, proxy.answer(call, &state).await));
    }
    let rows = state.get("crud_selected_items").and_then(Value::as_array).cloned().unwrap_or_default();
    let states = rows.into_iter().map(|row| {
        let mut one = state.clone();
        one.extend(row.as_object().cloned().unwrap_or_default());
        one
    });
    Ok(each_done(exchange, proxy.for_each(call, states).await))
}

/// The options of a field of a record's form, which names its list. `said`: what the list is about.
pub(crate) async fn options_of_a_record(
    exchange: Exchange<'_>,
    record: &'static TypeMeta,
    on_screen: Option<(&Drawing<'_>, &dyn Model)>,
    said: &Json,
    route: Json,
) -> Result<Increment, ActionError> {
    let rq = exchange.rq;
    let (kind, id) = (rq.parameter("_sourceKind").unwrap_or_default(), rq.parameter("_sourceId").unwrap_or_default());
    let Some(call) = options_of(exchange, record, kind, id)? else { return Ok(data("_restfetch", json!({}))) };
    let call = exchange.mateu.definitions().specs.sources.resolve(&call);
    let mut state = asked_with(rq);
    if let Some((drawing, record)) = on_screen {
        state = drawing.asked_with(record, state);
    }
    state.extend(said.clone());
    Ok(Proxy { mateu: exchange.mateu, route }.answer(proxied(&exchange, &call, &format!("{kind}/{id}"))?, &state).await)
}

/// What a button of a form inside a record calls, for who may press it.
pub(crate) async fn button_of_a_record(
    exchange: Exchange<'_>,
    (drawing, record): (&Drawing<'_>, &dyn Model),
    said: &Json,
    route: Json,
) -> Result<Increment, ActionError> {
    let id = exchange.rq.parameter("_sourceId").unwrap_or_default();
    let pressed = Rq { action_id: id.into(), ..exchange.rq.clone() };
    let found = Exchange { rq: &pressed, ..exchange }.call_of_a_button_in(drawing, record, &exchange.rq.component_state)?;
    let (owner, action, call) = found.ok_or_else(|| denied("the record has no such call"))?;
    let mut state = drawing.asked_with(record, asked_with(exchange.rq));
    state.extend(said.clone());
    of_a_list(exchange, call.call().wire("POST"), false, state, route, Some((owner, action))).await
}

/// The values a call is asked with: what the page has, and what the request adds.
fn asked_with(rq: &Rq) -> Json {
    let mut state = rq.component_state.clone();
    state.extend(rq.parameters.iter().filter(|(k, _)| !OF_THE_CALL.contains(&k.as_str())).map(|(k, v)| (k.clone(), v.clone())));
    state
}

/// The field an id is of, after the forms it is inside: `address-city`.
pub(crate) fn field_in(page: &'static TypeMeta, id: &str) -> Option<Vec<&'static FieldMeta>> {
    let (mut page, mut rest, mut path) = (page, id, vec![]);
    while page.field(rest).is_none() {
        let (segment, after) = rest.split_once('-')?;
        let field = page.field(segment)?;
        path.push(field);
        (page, rest) = (field.nested()?, after);
    }
    path.extend(page.field(rest));
    Some(path)
}

/// What a field of a screen in code takes its options from, for a caller who may see both.
fn options_of(exchange: Exchange<'_>, page: &'static TypeMeta, kind: &str, id: &str) -> Result<Option<Json>, ActionError> {
    let who = exchange.who();
    ensure_may_open(who, page)?;
    let Some(path) = field_in(page, id).filter(|_| kind == "options") else { return Ok(None) };
    let Some(options) = path.last().and_then(|field| field.rest_options.as_ref()) else { return Ok(None) };
    for field in path {
        if !may_read(who, field) {
            return Err(denied(&format!("field {id} denied")));
        }
        field.nested().map_or(Ok(()), |inside| ensure_may_open(who, inside))?;
    }
    Ok(Some(options.call().wire("GET")))
}

/// A call the shell declares, by what it is for.
async fn app_source(exchange: Exchange<'_>) -> Result<Increment, ActionError> {
    let (rq, definitions) = (exchange.rq, exchange.mateu.definitions());
    let shell = exchange.authored_app()?;
    let (role, field) = (rq.parameter("_appSource").unwrap_or_default(), rq.parameter("_field").unwrap_or_default());
    let Some(call) = shell.and_then(|(_, layout)| shell::declared_source(&layout, role, field)) else {
        return Ok(data("_restfetchError", json!({"status": 404, "message": "The app shell declares no such source"})));
    };
    let call = definitions.specs.sources.resolve(&call);
    let call = proxied(&exchange, &call, &format!("the source '{role}' of the shell"))?;
    let state = rq.parameters.iter().filter(|(k, _)| !k.starts_with('_')).map(|(k, v)| (k.clone(), v.clone())).collect();
    Ok(Proxy { mateu: exchange.mateu, route: definitions.specs.routes.params(&rq.route) }.answer(call, &state).await)
}
