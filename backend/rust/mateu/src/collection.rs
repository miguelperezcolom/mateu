//! A collection beside the detail of what is selected in it: a list, or a tree when its rows have rows.

use crate::component::{Component, EmptyState, Json, Listing, Prop, ResponsiveGrid};
use crate::core::increment::Increment;
use crate::core::registry::decoded;
use crate::core::request::{Answer, Exchange, Rq};
use crate::core::state::flattened;
use crate::core::sync::{Made, Outcome};
use crate::effect::{ActionError, Effect};
use crate::meta::TypeMeta;
use crate::{Model, RequestContext};
use serde_json::{Value, json};
use std::pin::Pin;

/// What a `#[ui]` struct implements to be one. The fields of the struct are not drawn.
pub trait CollectionDetail: Send + Sync + 'static {
    type Row: Send + Sync;
    /// The rows that match `search`, in their order; of a tree, the ones at the top.
    fn rows(&self, search: &str, request: &RequestContext) -> impl Future<Output = Result<Vec<Self::Row>, ActionError>> + Send;
    fn id_of(&self, row: &Self::Row) -> String;
    fn title_of(&self, row: &Self::Row) -> String;
    fn detail(&self, row: &Self::Row) -> Component;

    fn caption_of(&self, _row: &Self::Row) -> Option<String> {
        None
    }
    fn badges_of(&self, _row: &Self::Row) -> Vec<CollectionBadge> {
        vec![]
    }
    fn children_of<'r>(&self, _row: &'r Self::Row) -> &'r [Self::Row] {
        &[]
    }
    /// Whether the row opens its detail: the groups of a tree may not.
    fn selectable(&self, _row: &Self::Row) -> bool {
        true
    }
    /// Of a tree, whether the row itself matches: every word, in its title or its caption.
    fn matches(&self, row: &Self::Row, search: &str) -> bool {
        let text = format!("{} {}", self.title_of(row), self.caption_of(row).unwrap_or_default()).to_lowercase();
        search.to_lowercase().split_whitespace().all(|word| text.contains(word))
    }
    fn title_label(&self) -> String {
        String::new()
    }
    fn list_label(&self, count: usize) -> String {
        format!("{count} {}", if count == 1 { "item" } else { "items" })
    }
    fn list_width(&self) -> String {
        "24rem".into()
    }
    fn empty_detail(&self) -> Component {
        let empty = EmptyState::new("Select an item").icon("vaadin:list-select").description("Pick an item from the list to see its detail.");
        empty.style("flex: 1; margin-top: 3rem;").into()
    }
}

/// A chip of a row.
#[derive(Debug, Clone, Default)]
pub struct CollectionBadge {
    pub label: String,
}

impl CollectionBadge {
    pub fn new(label: impl Into<String>) -> Self {
        Self { label: label.into() }
    }
}

/// A collection as it is drawn: its rows on the wire, and the list beside the detail.
pub struct Gathered {
    rows: Vec<Value>,
    pane: Component,
}

/// A `CollectionDetail` whatever its rows: what the core works on.
pub trait AnyCollection: Send + Sync {
    fn gather<'a>(
        &'a self,
        search: &'a str,
        selected: Option<&'a str>,
        request: &'a RequestContext,
    ) -> Pin<Box<dyn Future<Output = Result<Gathered, ActionError>> + Send + 'a>>;
}

const MAX_DEPTH: usize = 64;

struct Walk<'w, T: CollectionDetail> {
    of: &'w T,
    search: &'w str,
    selected: Option<&'w str>,
    is_tree: bool,
    found: Option<&'w T::Row>,
}

impl<'w, T: CollectionDetail> Walk<'w, T> {
    fn row(&mut self, row: &'w T::Row, depth: usize) -> Option<Value> {
        let children: Vec<Value> =
            if self.is_tree && depth < MAX_DEPTH { self.of.children_of(row).iter().filter_map(|r| self.row(r, depth + 1)).collect() } else { vec![] };
        if self.is_tree && children.is_empty() && !self.of.matches(row, self.search) {
            return None;
        }
        let id = self.of.id_of(row);
        if self.selected == Some(id.as_str()) {
            self.found = Some(row);
        }
        let mut out = json!({"id": id, "title": self.of.title_of(row)});
        if let Some(caption) = self.of.caption_of(row) {
            out["caption"] = caption.into();
        }
        let badges: Vec<_> = self.of.badges_of(row).into_iter().map(|b| b.label).collect();
        if !badges.is_empty() {
            out["badges"] = badges.join(" · ").into();
        }
        if !self.of.selectable(row) {
            out["viewable"] = false.into();
        }
        if self.is_tree {
            out["children"] = children.into();
        }
        Some(out)
    }
}

fn below(row: &Value) -> &[Value] {
    row["children"].as_array().map_or(&[], Vec::as_slice)
}
fn count(rows: &[Value]) -> usize {
    rows.iter().map(|r| 1 + count(below(r))).sum()
}
fn any_has(rows: &[Value], member: &str) -> bool {
    rows.iter().any(|r| r.get(member).is_some() || any_has(below(r), member))
}

impl<T: CollectionDetail> AnyCollection for T {
    fn gather<'a>(
        &'a self,
        search: &'a str,
        selected: Option<&'a str>,
        request: &'a RequestContext,
    ) -> Pin<Box<dyn Future<Output = Result<Gathered, ActionError>> + Send + 'a>> {
        Box::pin(async move {
            let all = self.rows(search, request).await?;
            let is_tree = all.iter().any(|r| !self.children_of(r).is_empty());
            let mut walk = Walk { of: self, search, selected, is_tree, found: None };
            let rows: Vec<Value> = all.iter().filter_map(|r| walk.row(r, 0)).collect();
            let column = |id: &str, label: String, kind: &str, priority: i64| json!({"id": id, "label": label, "dataType": kind, "priority": priority});
            // The first column opens the row, and is the one a tree unfolds.
            let mut columns = vec![column("title", self.title_label(), "string", 1)];
            columns[0]["actionId"] = "view".into();
            if any_has(&rows, "caption") {
                columns.push(column("caption", String::new(), "string", 2));
            }
            if any_has(&rows, "badges") {
                columns.push(column("badges", String::new(), "status", 2));
            }
            let listing = Listing::new(COLLECTION).id(COLLECTION).subtitle(self.list_label(count(&rows))).searchable(false).columns(columns);
            let listing = listing.grid_layout(if is_tree { "tree" } else { "list" }).style("display: block; width: 100%;").slot("list");
            let mut listing = Component::from(listing);
            listing.put("allRowsVisible", Prop::Json(true.into()));
            let mut detail = walk.found.map_or_else(|| self.empty_detail(), |row| self.detail(row));
            detail.slot = Some("detail".into());
            let pane = ResponsiveGrid::new(vec![listing, detail]).id("collection-detail").columns(vec![self.list_width(), "1fr".into()]).stack_below("48rem");
            let mut pane = Component::from(pane);
            pane.put("gridTemplateAreas", Prop::Json("\"list detail\"".into()));
            Ok(Gathered { rows, pane })
        })
    }
}

const COLLECTION: &str = "collection";
const SELECTED: &str = "_selectedId";
const ITEM: &str = "item";
const REFRESH: &str = "filterCollection";
const OWN: &[&str] = &["search", "view", "selectCollectionItem", REFRESH];

/// The form around the collection.
#[crate::model]
#[derive(Default)]
struct CollectionForm {
    search: Option<String>,
    #[field(colspan = 2, label = "")]
    pane: Component,
}

/// Asked once the page's type is known, before it is made as an ordinary page.
pub(crate) async fn for_type(exchange: Exchange<'_>, meta: &'static TypeMeta) -> Answer {
    if (meta.create)().facets().collection.is_none() {
        return Ok(None);
    }
    let rq = exchange.rq;
    let mut drawing = exchange.drawing();
    let mut made = exchange.made(meta, &mut drawing)?;
    exchange.with_lists(&mut drawing, &*made.page).await?;
    let id = rq.action_id.as_str();
    let text = |v: Option<&Value>| v.filter(|v| !v.is_null()).map(|v| v.as_str().map_or_else(|| v.to_string(), String::from));
    let mut selected = text(rq.component_state.get(SELECTED));
    let mut picked = None;
    match id {
        "" => selected = in_query(&rq.route, ITEM).or(selected),
        "view" => {
            let row = rq.parameters.get("_clickedRow").and_then(|r| r.get("id"));
            picked = text(rq.parameters.get("id").filter(|v| !v.is_null()).or(row).or(rq.parameters.get("_item")));
        }
        "selectCollectionItem" => picked = text(rq.parameters.get("_item")),
        _ => {}
    }
    selected = picked.clone().or(selected);
    let effect = if id.is_empty() || OWN.contains(&id) {
        Effect::Refresh
    } else {
        match exchange.run(&mut drawing, &mut made).await? {
            Outcome::Answer(answer) => return Ok(Some(answer)),
            Outcome::Effect(effect) => effect,
        }
    };
    let (again, rest) = effect.without_refresh();
    let mut out = Increment::default();
    if again {
        let Some(collection) = made.page.facets().collection else { return Ok(None) };
        let search = rq.component_state.get("search").and_then(Value::as_str).unwrap_or_default();
        let gathered = collection.gather(search, selected.as_deref(), exchange.request).await?;
        let page = json!({
            "searchSignature": "", "pageSize": gathered.rows.len().max(1), "pageNumber": 0, "totalElements": gathered.rows.len(),
            "content": gathered.rows,
        });
        let data = json!({COLLECTION: {"page": page}});
        if id == "search" {
            return Ok(Some(Increment::fragment(json!({"targetComponentId": rq.initiator, "data": data, "action": "Replace"}))));
        }
        let form = CollectionForm { search: said(search), pane: gathered.pane };
        out = drawn(exchange, &made, &form, selected.as_deref(), data);
    }
    if let Some(item) = picked.filter(|i| !i.trim().is_empty()) {
        // A reload, a shared link or the back button land on the same item.
        let address = json!({"targetComponentId": rq.initiator, "type": "PushStateToHistory", "data": with_query(&rq.route, ITEM, &item)});
        out.commands.insert(0, address);
    }
    Ok(Some(out.and(exchange.answer(&drawing, &*made.page, rest))))
}

fn said(text: &str) -> Option<String> {
    (!text.is_empty()).then(|| text.into())
}

fn drawn(exchange: Exchange, made: &Made, form: &CollectionForm, selected: Option<&str>, data: Value) -> Increment {
    let (rq, page): (&Rq, &dyn Model) = (exchange.rq, &*made.page);
    let mut drawing = exchange.drawing();
    drawing.host_route = rq.consumed_route.clone().unwrap_or_else(|| "_empty".into());
    let mut component = drawing.view(page);
    let kind = page.meta().page_template.as_deref().unwrap_or("collection");
    component["pageType"] = kind.into();
    if let Some(head) = component["children"].get_mut(0).filter(|c| c["metadata"]["type"] == "Page") {
        head["metadata"]["pageType"] = kind.into();
        head["children"] = drawing.form_cards(form, false).into();
    }
    let mut state: Json = component["initialData"].as_object().cloned().unwrap_or_default();
    state.insert("search".into(), form.search.clone().into());
    state.insert(SELECTED.into(), selected.into());
    component["initialData"] = state.clone().into();
    if let Some(actions) = component["actions"].as_array_mut() {
        for id in OWN {
            if !actions.iter().any(|a| a["id"] == *id) {
                actions.push(json!({"id": id, "validationRequired": false}));
            }
        }
    }
    let refresh = json!({"type": "AutoSave", "actionId": REFRESH, "debounceMillis": 400});
    match component["triggers"].as_array_mut() {
        Some(triggers) => triggers.push(refresh),
        None => component["triggers"] = json!([refresh]),
    }
    let mut out = drawing.fragment(page, component, rq);
    if let Some(fragment) = out.fragments.first_mut() {
        fragment["state"] = flattened(&state, page.meta()).into();
        fragment["data"] = data;
    }
    out
}

/// The value of a parameter of the route's query.
fn in_query(route: &str, name: &str) -> Option<String> {
    let query = route.split_once('?')?.1.split('#').next()?;
    let pairs = query.split('&').map(|pair| pair.split_once('=').unwrap_or((pair, "")));
    let plain = |text: &str| decoded(&text.replace('+', " "));
    pairs.filter(|(key, _)| plain(key) == name).map(|(_, value)| plain(value)).find(|v| !v.trim().is_empty())
}

/// The route with a parameter set, and the others as they were.
fn with_query(route: &str, name: &str, value: &str) -> String {
    let (path, query) = route.split_once('?').unwrap_or((route, ""));
    let others = query.split('&').filter(|pair| !pair.is_empty() && decoded(pair.split('=').next().unwrap_or_default()) != name);
    let own = format!("{name}={}", encoded(value));
    format!("{path}?{}", others.map(String::from).chain([own]).collect::<Vec<_>>().join("&"))
}

/// `encodeURIComponent`.
pub(crate) fn encoded(text: &str) -> String {
    let plain = |b: u8| b.is_ascii_alphanumeric() || b"-_.!~*'()".contains(&b);
    text.bytes().map(|b| if plain(b) { char::from(b).to_string() } else { format!("%{b:02X}") }).collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_selection_in_the_address() {
        assert_eq!(with_query("/a?x=1&item=2", "item", "a b/ñ"), "/a?x=1&item=a%20b%2F%C3%B1");
        assert_eq!(in_query("/a?x=1&item=a%20b%2F%C3%B1#z", "item").as_deref(), Some("a b/ñ"));
        assert_eq!(in_query("/a?item=", "item"), None);
    }
}
