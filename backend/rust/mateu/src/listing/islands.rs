//! A list inside a page: what the page says it is about is sealed when the page is drawn, and the list moves from its
//! rows to a record and back without leaving its place.

use super::columns::FULL_WIDTH;
use super::lists::Served;
use super::search::total_of;
use crate::Model;
use crate::component::Json;
use crate::core::access;
use crate::core::build::{Node, obj, on};
use crate::core::drawing::{Drawing, RecordMode};
use crate::core::increment::Increment;
use crate::core::registry::normalize_route;
use crate::core::request::{Exchange, Rq, final_address};
use crate::core::view::title_of;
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
        let (rq, who) = (ex.rq, ex.request.identity.as_ref());
        let path = rq.path();
        let refused = |why: &str| ActionError::from(Forbidden(format!("{why}: /{path}")));
        let mut of_a_page = true;
        let (list, from, base) = if let Some(rest) = path.strip_prefix("_subresource/") {
            let mut parts = rest.split('/');
            let (host, field) = (parts.next().unwrap_or_default(), parts.next().unwrap_or_default());
            let owner = ex.mateu.registry().part(host).ok_or_else(|| refused("no such list"))?;
            ex.ensure_open_page(owner)?;
            // Who may open the record that has the list, only its own list knows.
            of_a_page = ex.mateu.registry().by_name(host).is_some();
            let drawing = Drawing::new(ex.mateu, ex.request, &rq.route);
            let of = owner.field(field).filter(|f| drawing.offers_list(f)).and_then(FieldMeta::embedded_list);
            (of.ok_or_else(|| refused("no such list"))?, Some(format!("{host}.{field}")), format!("_subresource/{host}/{field}"))
        } else if marked(rq, EMBEDDED) {
            let Some((list, prefix)) = ex.mateu.registry().resolve_by_prefix(path).filter(|(p, _)| p.is_list()) else { return Ok(None) };
            (list, None, prefix)
        } else {
            return Ok(None);
        };
        let seal = rq.component_state.get(SEAL).and_then(Value::as_str).or(marker(&rq.route, SEAL)).unwrap_or_default();
        let sealed = ex.mateu.sealer().open(&about(list, who), seal).filter(|sealed| {
            let of_another = from.is_some_and(|from| sealed.get("from").and_then(Value::as_str) != Some(&from));
            !of_another && sealed.get("until").and_then(Value::as_u64).is_some_and(|until| until >= now())
        });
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
        out.island = Some(Island { seal: seal.into(), hides_title: marked(rq, HIDE_TITLE), inner, without });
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
        let readable = |name: &str| self.meta.field(name).is_none_or(|f| access::may_read(self.ex.request.identity.as_ref(), f));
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
        for fragment in answer.fragments.iter_mut().filter(|f| f["component"]["serverSideType"] == self.meta.name) {
            for at in ["/component/initialData", "/state"] {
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

/// What a page says a list is about.
struct Scope {
    values: Json,
    without: Option<&'static str>,
}

impl Drawing<'_> {
    /// Whether the caller has the list of a field on their screen.
    pub fn offers_list(&self, field: &FieldMeta) -> bool {
        let shown = field.subresource.as_ref().is_none_or(|s| self.mateu.shows(s.show.as_deref()));
        shown && access::may_read(self.who(), field) && field.embedded_list().is_none_or(|l| access::holds(self.who(), l.eyes_only.as_ref()))
    }

    /// The value of a field a list depends on; nothing when it could be the browser's word.
    fn trusted(&self, page: &dyn Model, name: &str) -> Option<Value> {
        if let Some(value) = self.scope.get(name) {
            return Some(value.clone());
        }
        let field = page.meta().field(name)?;
        let as_is = |page: &dyn Model| page.field(name).map(|v| v.to_wire());
        let typed = match self.mode {
            Some(RecordMode::New) => true,
            Some(_) => self.touched && !self.shut(page, field) && name != "id" && !field.editable_only_when_creating,
            None => !self.shut(page, field),
        };
        if !typed {
            as_is(page)
        } else if self.mode.is_some() {
            None
        } else {
            let mut fresh = (page.meta().create)();
            fresh.open(self.request);
            as_is(&*fresh)
        }
    }

    fn scope_of(&self, field: &FieldMeta, list: &TypeMeta, page: &dyn Model) -> Scope {
        let host = page.meta();
        let declared = field.subresource.iter().flat_map(|s| &s.context).filter_map(|c| c.split_once('=')).map(|(to, from)| (to.trim(), from.trim()));
        let declared: Vec<_> = declared.collect();
        let same = list.fields.iter().map(|f| f.id).filter(|id| self.scope.contains_key(*id) || host.field(id).is_some_and(|f| f.nested().is_none()));
        let same = same.filter(|id| declared.iter().all(|(to, _)| to != id)).map(|id| (id, id));
        let mut out = Scope { values: Json::new(), without: None };
        for (to, from) in same.chain(declared.iter().copied()) {
            let value = self.trusted(page, from).unwrap_or_default();
            if is_blank(&value) {
                out.without = Some(if self.mode == Some(RecordMode::New) { "Save the record first" } else { "There is no record to work on here." });
            }
            out.values.insert(to.into(), value);
        }
        out
    }

    fn title_of_list(&self, list: &TypeMeta) -> String {
        self.t(&title_of(&*(list.create)()))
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
        let sealed = json!({"from": format!("{}.{}", host.name, field.id), "until": now() + EIGHT_HOURS, "scope": scope.values, "without": scope.without});
        let seal = self.mateu.sealer().seal(&about(list, self.who()), &obj(sealed));
        let mut marks = format!("{route}?{EMBEDDED}=1&{HIDE_TITLE}=1");
        if !scope.values.is_empty() {
            marks.push_str(&format!("&_scope={}", scope.values.keys().map(String::as_str).collect::<Vec<_>>().join(",")));
        }
        if options.load.as_deref() != Some("EAGER") {
            marks.push_str("&_lazy=1");
        }
        marks.push_str(&format!("&{SEAL}={seal}"));
        let id = format!("_{}{}", self.prefix, field.id);
        let app = json!({
            "title": "", "variant": "MEDIATOR", "route": route, "homeRoute": marks, "homeConsumedRoute": route, "homeServerSideType": list.name,
            "serverSideType": list.name, "layout": "SINGLE_SLOT", "rootRoute": "_empty", "style": FULL_WIDTH,
        });
        let mut initial = scope.values;
        initial.retain(|name, _| list.field(name).is_none_or(|f| access::may_read(self.who(), f)));
        initial.extend(obj(json!({EMBEDDED: true, HIDE_TITLE: true, SEAL: seal})));
        let island = json!({
            "type": "ServerSide", "id": id, "serverSideType": list.name, "route": marks, "style": FULL_WIDTH, "initialData": initial,
            "children": [Node::new("App", app).id(&format!("{id}_app")).style(FULL_WIDTH).done()],
        });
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
