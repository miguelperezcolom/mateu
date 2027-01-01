//! A list inside a page: what the page says it is about is sealed when the page is drawn, and the list moves from its
//! rows to a record and back without leaving its place.

use super::columns::FULL_WIDTH;
use super::lists::Served;
use super::search::total_of;
use super::text_of;
use crate::Model;
use crate::component::Json;
use crate::core::access;
use crate::core::build::{Node, obj, on};
use crate::core::drawing::{Drawing, RecordMode};
use crate::core::increment::Increment;
use crate::core::registry::normalize_route;
use crate::core::request::{Exchange, Rq, final_address};
use crate::effect::{ActionError, Forbidden};
use crate::meta::{FieldMeta, Subresource, TypeMeta};
use serde_json::{Value, json};
use std::time::{SystemTime, UNIX_EPOCH};

const EMBEDDED: &str = "_embeddedMediator";
const HIDE_TITLE: &str = "_hideTitle";
const SEAL: &str = "_seal";
const INNER: &str = "_islandRoute";
const SCOPE: &str = "_pageScope";
const EIGHT_HOURS: u64 = 8 * 60 * 60;

/// The place of a list in a page.
#[derive(Debug, Clone)]
pub struct Island {
    seal: String,
    hides_title: bool,
    /// Where in the list it is, from its route on: `/g1/edit`.
    pub inner: String,
    /// What there is to say instead of an answer, when the page has no record for the list to be about.
    pub without: Option<String>,
    /// The page wants its records in a drawer.
    pub in_drawer: bool,
}

fn now() -> u64 {
    SystemTime::now().duration_since(UNIX_EPOCH).map_or(0, |d| d.as_secs())
}

fn about<'t>(list: &'t TypeMeta, who: Option<&'t crate::Identity>) -> [&'t str; 3] {
    ["scope", list.name, who.map_or("", |w| &w.name)]
}

fn is_blank(value: &Value) -> bool {
    value.is_null() || value.as_str().is_some_and(|v| v.trim().is_empty())
}

/// The value of a parameter of a route's query.
fn marker<'r>(route: &'r str, name: &str) -> Option<&'r str> {
    let (_, query) = route.split_once('?')?;
    query.split('&').find_map(|pair| pair.strip_prefix(name)?.strip_prefix('='))
}

fn marked(rq: &Rq, name: &str) -> bool {
    marker(&rq.route, name) == Some("1") || matches!(rq.component_state.get(name), Some(Value::Bool(true)))
}

impl<'a> Served<'a> {
    /// The list of a request that comes from a page that embeds it. Without the seal of that page nothing is answered.
    pub fn in_a_page(ex: Exchange<'a>) -> Result<Option<Self>, ActionError> {
        let (rq, who) = (ex.rq, ex.who());
        let path = rq.path();
        let refused = |why: &str| ActionError::from(Forbidden(format!("{why}: /{path}")));
        let mut of_a_page = true;
        let seal = rq.component_state.get(SEAL).and_then(Value::as_str).or(marker(&rq.route, SEAL)).unwrap_or_default();
        let is_marked = marked(rq, EMBEDDED);
        let (list, from, base) = if let Some(rest) = path.strip_prefix("_subresource/") {
            let mut parts = rest.split('/');
            let (host, field) = (parts.next().unwrap_or_default(), parts.next().unwrap_or_default());
            let owner = ex.mateu.registry().part(host).ok_or_else(|| refused("no such list"))?;
            ex.ensure_open_page(owner)?;
            // Who may open the record that has the list, only its own list knows.
            of_a_page = ex.mateu.registry().by_name(host).is_some_and(|page| page.is(owner));
            let drawing = ex.drawing();
            let of = owner.field(field).filter(|f| drawing.offers_list(f)).and_then(FieldMeta::embedded_list);
            (of.ok_or_else(|| refused("no such list"))?, Some(format!("{host}.{field}")), format!("_subresource/{host}/{field}"))
        } else if is_marked || !seal.is_empty() {
            let Some((list, prefix)) = ex.mateu.registry().resolve_by_prefix(path).filter(|(p, _)| p.is_list()) else { return Ok(None) };
            (list, None, prefix)
        } else {
            return Ok(None);
        };
        let of_a_field = from.is_some();
        let sealed = ex.mateu.sealer().open(&about(list, who.identity), seal).filter(|sealed| {
            let of_another = from.is_some_and(|from| sealed.get("from").and_then(Value::as_str) != Some(&from));
            !of_another && sealed.get("until").and_then(Value::as_u64).is_some_and(|until| until >= now())
        });
        // The seal of another list says nothing of this one, which is asked for at its own address.
        if sealed.is_none() && !is_marked && !of_a_field {
            return Ok(None);
        }
        // Of a list with no fields its page can say nothing, and there is nothing to forge.
        if sealed.is_none() && !(of_a_page && list.fields.is_empty()) {
            return Err(refused("a list without the seal of its page"));
        }
        let sealed = sealed.unwrap_or_default();
        let named = path.strip_prefix(&base).unwrap_or_default();
        let carried = rq.component_state.get(INNER).and_then(Value::as_str).filter(|_| named.is_empty() && !rq.is_load());
        let carried = carried.map(final_address).unwrap_or_default();
        let inner = if named.is_empty() { &carried } else { named }.split('?').next().unwrap_or_default().to_string();
        if access::has_unsafe_segments(&inner) || !(inner.is_empty() || inner.starts_with('/')) {
            return Err(refused("not a record of the list"));
        }
        let mut out = Self::new(ex, list, &base);
        out.scope = sealed.get("scope").and_then(Value::as_object).cloned().unwrap_or_default();
        let without = sealed.get("without").and_then(Value::as_str).map(String::from);
        let in_drawer = sealed.get("drawer") == Some(&Value::Bool(true));
        out.island = Some(Island { seal: seal.into(), hides_title: marked(rq, HIDE_TITLE), inner, without, in_drawer });
        Ok(Some(out))
    }

    /// There is no record yet: no rows, and nothing else to do.
    pub fn of_nothing(&self, why: &str) -> Increment {
        if self.ex.rq.action_id != "search" {
            return Increment::message(json!({"variant": "info", "position": "middle", "title": "", "text": self.drawing().t(why), "duration": 3000}));
        }
        let size = self.ex.rq.component_state.get("size").and_then(Value::as_u64).filter(|s| *s > 0).unwrap_or(10);
        let page = json!({"content": [], "pageSize": size, "pageNumber": 0, "totalElements": 0});
        Increment::fragment(json!({"targetComponentId": self.ex.rq.initiator, "data": {"crud": {"page": page}}, "action": "Replace"}))
    }

    /// The answer as it stays in its place: where the list goes is drawn there, and the window is the page's.
    pub async fn kept_inside(&self, island: &Island, mut answer: Increment) -> Result<Increment, ActionError> {
        let mut inner = island.inner.clone();
        let own = |route: &str| {
            let rest = route.strip_prefix(self.base.as_str())?;
            (rest.is_empty() || rest.starts_with('/')).then(|| rest.trim_end_matches('/').to_string())
        };
        let going = answer.commands.iter().position(|c| c["type"] == "NavigateTo" && c["data"].as_str().is_some_and(|to| own(to).is_some()));
        if let Some(at) = going {
            inner = answer.commands.remove(at)["data"].as_str().and_then(own).unwrap_or_default();
            let rq = Rq {
                route: format!("{}{inner}", self.base),
                action_id: String::new(),
                parameters: Json::new(),
                component_state: self.scope.clone(),
                ..self.ex.rq.clone()
            };
            let mut there = Served { ex: Exchange { rq: &rq, ..self.ex }, ..self.clone() };
            there.island = Some(Island { inner: inner.clone(), ..island.clone() });
            let page = Box::pin(there.answered()).await?;
            answer = answer.and(page);
        }
        answer.commands.retain(|c| !matches!(c["type"].as_str(), Some("SetWindowTitle" | "PushStateToHistory")));
        let readable = |name: &str| self.meta.field(name).is_none_or(|f| access::may_read(self.ex.who(), f));
        let shown: Json = self.scope.iter().filter(|(k, _)| readable(k)).map(|(k, v)| (k.clone(), v.clone())).collect();
        let mut carried = json!({EMBEDDED: true, SEAL: island.seal, INNER: inner});
        if island.hides_title {
            carried[HIDE_TITLE] = true.into();
        }
        if !shown.is_empty() {
            carried[SCOPE] = shown.clone().into();
        }
        if !island.inner.is_empty() && inner.is_empty() {
            for name in self.record_fields().filter(|name| !self.scope.contains_key(*name)) {
                carried[name] = Value::Null;
            }
        }
        for fragment in &mut answer.fragments {
            let is_mine = |component: &Value| component["serverSideType"] == self.meta.name;
            let places: &[&str] = if is_mine(&fragment["component"]) {
                &["/component/initialData", "/state"]
            } else if is_mine(&fragment["component"]["metadata"]["content"]) {
                &["/component/metadata/content/initialData", "/component/metadata/initialData"]
            } else {
                continue;
            };
            for at in places {
                let (parent, name) = at.rsplit_once('/').unwrap_or_default();
                let Some(holder) = fragment.pointer_mut(parent).and_then(Value::as_object_mut) else { continue };
                let had = holder.get(name).and_then(Value::as_object).filter(|s| !s.is_empty()).cloned();
                let mut state = had.unwrap_or_else(|| shown.clone());
                // With its nulls: they empty what the record left in the browser.
                state.extend(carried.as_object().cloned().unwrap_or_default());
                holder.insert(name.into(), state.into());
            }
        }
        Ok(answer)
    }

    fn record_fields(&self) -> impl Iterator<Item = &'static str> {
        self.meta.records().into_iter().flat_map(|r| r.fields.iter().map(|f| f.id))
    }
}

/// What the page around a list shows.
#[derive(Default)]
pub struct OnScreen {
    fixed: Json,
    typed: Json,
}

fn names_nobody(value: &Value) -> bool {
    is_blank(value) || *value == json!(0) || *value == json!(false)
}

/// Whether a field has nothing to say: for an `Option`, only its `None`; `Some(0)` and `Some(false)` are values.
fn says_nothing_of(field: Option<&FieldMeta>, value: &Value) -> bool {
    if field.is_some_and(|f| f.nullable) { is_blank(value) } else { names_nobody(value) }
}

/// What a page says a list is about.
struct Scope {
    values: Json,
    without: Option<&'static str>,
    in_drawer: bool,
}

impl Drawing<'_> {
    /// Whether the caller has the list of a field on their screen.
    pub fn offers_list(&self, field: &FieldMeta) -> bool {
        let shown = field.subresource.as_ref().is_none_or(|s| self.mateu.shows(s.show.as_deref()));
        shown && access::may_read(self.who(), field) && field.embedded_list().is_none_or(|l| access::may_open(self.who(), l))
    }

    /// The value of a field a list depends on; nothing when it could be the browser's word on a record.
    fn trusted(&self, page: &dyn Model, name: &str) -> Option<Value> {
        if let Some(value) = self.scope.get(name) {
            return Some(value.clone());
        }
        let field = page.meta().field(name)?;
        let typed = match self.mode {
            Some(RecordMode::New) => true,
            Some(_) => self.touched && !self.shut(page, field) && name != "id" && !field.editable_only_when_creating,
            // What the user writes in a page is theirs to say.
            None => false,
        };
        page.field(name).filter(|_| !typed).map(|v| v.to_wire())
    }

    /// What a page says of a list it has in a field: by what a `context` names, or else by the fields of the same name.
    /// What the page's own code put in the list says the rest.
    fn scope_of(&self, field: &FieldMeta, list: &TypeMeta, page: &dyn Model) -> Scope {
        const NONE: &str = "There is no record to work on here.";
        let host = page.meta();
        let declared = field.subresource.iter().flat_map(|s| &s.context).map(|c| c.split_once('=').unwrap_or((c, c)));
        let declared: Vec<_> = declared.map(|(to, from)| (to.trim(), from.trim())).collect();
        let is_new = self.mode == Some(RecordMode::New);
        let held = page.field(field.id).and_then(|f| f.model());
        let fresh = (list.create)();
        let mut out = Scope { values: Json::new(), without: None, in_drawer: field.edit_in_drawer };
        let (mut parents, mut fixed, mut empty) = (0, false, 0);
        for to in list.fields.iter().filter(|f| !f.has_no_value()).map(|f| f.id) {
            let explicit = declared.iter().find(|(name, _)| *name == to).map(|(_, from)| *from);
            let from = explicit.unwrap_or(to);
            let has = self.scope.contains_key(from) || host.field(from).is_some_and(|f| f.nested().is_none());
            let own = held
                .and_then(|h| h.field(to))
                .map(|v| v.to_wire())
                .filter(|v| !says_nothing_of(list.field(to), v) && fresh.field(to).is_none_or(|f| f.to_wire() != *v));
            if !has && explicit.is_none() {
                out.values.extend(own.map(|own| (to.to_string(), own)));
                continue;
            }
            let value = self.trusted(page, from);
            if value.is_none() && !is_new && host.field(from).is_some() {
                out.without = Some(NONE);
            }
            let mut value = value.unwrap_or_default();
            // A number nobody set is 0: a real one when the address or the store gave it.
            let never_zero = host.field(from).is_some_and(|f| f.nullable);
            let is_empty = |v: &Value| is_blank(v) || !never_zero && *v == json!(0) && !self.scope.contains_key(from) && (self.mode.is_none() || is_new);
            if is_empty(&value) {
                value = own.unwrap_or(value);
            }
            // A `context` names the parents: what else the page says under a name of the list's is a filter, not one.
            if declared.is_empty() || explicit.is_some() {
                parents += 1;
                empty += usize::from(is_empty(&value));
                fixed |= self.mode.is_some() || self.scope.contains_key(from) || host.field(from).is_none_or(|f| self.shut(page, f));
                if is_new && explicit.is_some() && is_blank(&value) {
                    out.without = Some("Save the record first");
                }
            }
            out.values.insert(to.into(), value);
        }
        if parents > 0 && fixed && empty == parents {
            out.without = Some(if is_new { "Save the record first" } else { NONE });
        }
        out
    }

    /// What is on the screen of a page: what the caller cannot have written, and what they can.
    pub fn over(&self, page: &dyn Model) -> Self {
        let mut out = self.clone();
        let mut screen = OnScreen::default();
        for (name, value) in &self.scope {
            screen.fixed.insert(name.clone(), value.clone());
        }
        for field in page.meta().fields.iter().filter(|f| !f.has_no_value() && f.nested().is_none() && f.row().is_none()) {
            let Some(value) = page.field(field.id).map(|v| v.to_wire()) else { continue };
            let is_fixed = self.mode == Some(RecordMode::View) || self.scope.contains_key(field.id) || self.shut(page, field);
            if is_fixed { &mut screen.fixed } else { &mut screen.typed }.insert(field.id.into(), value);
        }
        out.on_screen = Some(std::sync::Arc::new(screen));
        out
    }

    /// A list the application's code shows on its own, in a dialog or in a tree. It is about what the code gave it, if
    /// that is not what the user wrote: such a list goes with no seal, and is refused.
    pub fn island_of_view(&self, view: &dyn Model) -> Value {
        let list = view.meta();
        let nothing = || Node::new("Div", json!({})).done();
        let Some(route) = list.route.as_deref().map(normalize_route).filter(|r| !r.is_empty() && !r.contains(':')) else {
            self.mateu.log(&format!("{} is shown by code and has no route of its own, so nobody can ask it for its rows: give it one with #[ui]", list.name));
            return nothing();
        };
        if !access::may_open(self.who(), list) {
            return nothing();
        }
        let mut scope = Scope { values: Json::new(), without: None, in_drawer: false };
        for field in list.fields.iter().filter(|f| !f.has_no_value()) {
            scope.values.extend(view.field(field.id).map(|v| (field.id.to_string(), v.to_wire())));
        }
        let screen = self.on_screen.clone().unwrap_or_default();
        let said: Vec<&Value> = scope.values.values().filter(|v| !names_nobody(v)).collect();
        let is_in = |values: &Json, value: &Value| values.values().any(|v| text_of(v) == text_of(value));
        let handed = said.iter().any(|v| is_in(&screen.fixed, v));
        let written = said.iter().any(|v| is_in(&screen.typed, v) && !is_in(&screen.fixed, v));
        let shared = list.fields.iter().filter_map(|f| Some((scope.values.get(f.id)?, screen.fixed.get(f.id)?)));
        // What the page says under the same name, and the list does not, was not handed over.
        let mut parents = shared.filter(|(own, page)| !names_nobody(own) || names_nobody(page)).peekable();
        if !handed && parents.peek().is_some() && parents.all(|(own, _)| names_nobody(own)) {
            scope.without = Some("There is no record to work on here.");
        }
        self.island(list, &format!("/{route}"), scope, (!written).then_some("a view"), "_list")
    }

    fn island(&self, list: &'static TypeMeta, route: &str, scope: Scope, from: Option<&str>, id: &str) -> Value {
        let mut marks = format!("{route}?{EMBEDDED}=1&{HIDE_TITLE}=1");
        if !scope.values.is_empty() {
            marks.push_str(&format!("&_scope={}", scope.values.keys().map(String::as_str).collect::<Vec<_>>().join(",")));
        }
        let mut held = obj(json!({EMBEDDED: true, HIDE_TITLE: true}));
        if let Some(from) = from {
            let sealed = json!({"from": from, "until": now() + EIGHT_HOURS, "scope": scope.values, "without": scope.without, "drawer": on(scope.in_drawer)});
            held.insert(SEAL.into(), self.mateu.sealer().seal(&about(list, self.who().identity), &obj(sealed)).into());
        }
        let mut initial = scope.values;
        initial.retain(|name, _| list.field(name).is_none_or(|f| access::may_read(self.who(), f)));
        initial.extend(held);
        json!({
            "type": "ServerSide", "id": id, "serverSideType": list.name, "route": marks, "style": FULL_WIDTH, "initialData": initial,
        })
    }

    fn title_of_list(&self, list: &TypeMeta) -> String {
        self.title_of(&*(list.create)())
    }

    /// The tab of a list: its key, and what it says.
    pub fn tab_of_list(&self, field: &FieldMeta) -> (String, String) {
        let list = field.embedded_list();
        match field.subresource.as_ref().and_then(|s| s.tab.as_deref()).filter(|t| !t.trim().is_empty()) {
            Some(key) => (crate::core::naming::kebab(key), crate::core::naming::humanize_constant(&key.replace('-', " "))),
            None => {
                let title = list.map(|l| self.title_of_list(l)).unwrap_or_default();
                (crate::core::naming::kebab(&title), title)
            }
        }
    }

    /// The list of a field, in its place. `said`: the titles already around it.
    pub fn island_of_list(&self, field: &FieldMeta, page: &dyn Model, said: &[&str]) -> Option<Value> {
        let list = field.embedded_list().filter(|_| self.offers_list(field))?;
        let default = Subresource::default();
        let options = field.subresource.as_ref().unwrap_or(&default);
        let host = page.meta();
        let scope = self.scope_of(field, list, page);
        let route = match list.route.as_deref().map(normalize_route).filter(|r| !r.is_empty() && !r.contains(':')) {
            Some(route) => format!("/{route}"),
            None => format!("/_subresource/{}/{}", host.name, field.id),
        };
        let mut island = self.island(list, &route, scope, Some(&format!("{}.{}", host.name, field.id)), &format!("_{}{}", self.prefix, field.id));
        let mut marks = island["route"].as_str().unwrap_or_default().to_string();
        if options.load.as_deref() != Some("EAGER") {
            marks.push_str("&_lazy=1");
        }
        marks.push_str(&format!("&{SEAL}={}", island["initialData"][SEAL].as_str().unwrap_or_default()));
        let app = json!({
            "title": "", "variant": "MEDIATOR", "route": route, "homeRoute": marks, "homeConsumedRoute": route, "homeServerSideType": list.name,
            "serverSideType": list.name, "layout": "SINGLE_SLOT", "rootRoute": "_empty", "style": FULL_WIDTH,
        });
        island["children"] = json!([Node::new("App", app).id(&format!("_{}{}_app", self.prefix, field.id)).style(FULL_WIDTH).done()]);
        island["route"] = marks.into();
        let title = self.title_of_list(list);
        let repeated = said.iter().any(|s| s.trim().eq_ignore_ascii_case(title.trim()));
        let mut content = vec![];
        let text = |kind: &str, text: String, class: &str| Node::new("Text", json!({"text": text, "container": kind, "noMargins": on(true)})).css(class);
        if options.show_title.unwrap_or(!repeated) {
            content.push(text("h3", title, "mateu-subresource-title").done());
        }
        if let Some(help) = self.opt_t(options.help.as_deref()) {
            let style = "color: var(--lumo-secondary-text-color, #666); margin: 0 0 .5rem 0;";
            content.push(text("p", help, "mateu-subresource-help").style(style).done());
        }
        let content = if content.is_empty() {
            island
        } else {
            content.push(island);
            Node::new("VerticalLayout", json!({})).children(content).css("mateu-subresource").style("width: 100%; gap: .25rem;").done()
        };
        let props = json!({"label": "", "content": content, "colspan": self.form_columns(host)});
        Some(Node::new("CustomField", props).id(field.id).style(FULL_WIDTH).done())
    }
}

impl Exchange<'_> {
    /// Before a page is drawn: that its lists can be, and how many rows have the ones whose tab says it.
    pub async fn with_lists(&self, drawing: &mut Drawing<'_>, page: &dyn Model) -> Result<(), ActionError> {
        for field in &page.meta().fields {
            let Some(list) = field.embedded_list() else { continue };
            let Some(options) = &field.subresource else {
                if list.route.is_none() {
                    let text = format!("{}.{} is a list with no address: it needs #[field(subresource)]", page.meta().name, field.id);
                    return Err(std::io::Error::other(text).into());
                }
                continue;
            };
            let scope = drawing.scope_of(field, list, page);
            if options.load.as_deref() != Some("EAGER") || !drawing.visible(field) || !drawing.offers_list(field) || scope.without.is_some() {
                continue;
            }
            let mut there = Served::new(*self, list, &format!("_subresource/{}/{}", page.meta().name, field.id));
            there.scope = scope.values;
            match total_of(&*there.made()).await {
                Ok(total) => drop(drawing.counts.insert(field.id.into(), total.into())),
                // The list says it itself when it is asked for its rows.
                Err(error) => self.mateu.log(&format!("The rows of {} were not counted: {}", list.name, error.0)),
            }
        }
        Ok(())
    }
}
