//! A page, whole: its header, its content and what it says to the browser about its actions.

use super::access;
use super::build::{Node, metadata, new_id, obj, on, said};
use super::drawing::Drawing;
use super::fields::NESTED_ACTION;
use super::header::triggered;
use super::increment::Increment;
use super::naming::{action_id, humanize};
use super::request::Rq;
use super::state::{SEAL, flattened};
use crate::component::Json;
use crate::definitions::{for_the_client, is_proxied};
use crate::meta::{ActionMeta, FieldMeta, Kind, TypeMeta};
use crate::row_actions::is_row_action;
use crate::{Component, Model};
use serde_json::{Value, json};

const COMPACT: &str = ";--vaadin-form-layout-row-spacing:0.2rem;--vaadin-form-layout-label-spacing:0.05rem;\
    --vaadin-card-padding:0.2rem 0.7rem;--vaadin-card-gap:0.15rem;\
    --lumo-size-xl:2.2rem;--lumo-size-l:1.8rem;--lumo-size-m:1.35rem;--lumo-size-s:1.2rem;\
    --lumo-size-xs:1.05rem;--lumo-space-xl:0.9rem;--lumo-space-l:0.45rem;--lumo-space-m:0.3rem;\
    --lumo-space-s:0.18rem;--lumo-space-xs:0.1rem;--lumo-line-height-m:1.15;\
    --mateu-label-font-size:var(--lumo-font-size-xs);--mateu-label-padding-bottom:1px;\
    --mateu-label-line-height:1.1;--mateu-compact:1;";
const LIST_ACTIONS: [&str; 12] =
    ["_create", "_create-and-stay", "_add", "_select", "_selected", "_prev", "_next", "_save", "_remove", "_move-up", "_move-down", "_cancel"];
const VALIDATING: [&str; 3] = ["_create", "_create-and-stay", "_save"];
const REST_DATA: &str = "__restdata__";
const MAX_NESTED: usize = 6;

/// The actions of a page, in the order the browser gets them, each once.
#[derive(Default)]
pub struct Offered(Vec<Json>);

impl Offered {
    pub fn into_actions(self) -> Vec<Value> {
        self.0.into_iter().map(Value::from).collect()
    }
    fn has(&self, id: &str) -> bool {
        self.0.iter().any(|a| a["id"] == id)
    }
    fn add(&mut self, action: Json) {
        if !self.has(action["id"].as_str().unwrap_or_default()) {
            self.0.push(action);
        }
    }
    fn plain(&mut self, id: &str) {
        self.add(obj(json!({"id": id, "validationRequired": false})));
    }
}

/// Whether a list field offers the row action of this suffix (`not_creatable` / `not_deletable`).
pub fn rows_allow(field: &FieldMeta, suffix: &str) -> bool {
    match suffix {
        "_add" | "_create" | "_create-and-stay" => !field.not_creatable,
        "_remove" => !field.not_deletable,
        _ => true,
    }
}

/// Whether a form (not a list) has a list whose rows carry buttons.
pub fn has_row_buttons(page: &TypeMeta) -> bool {
    !page.is_list() && page.fields.iter().any(|f| f.row().is_some_and(|row| row.fields.iter().any(|c| is_row_action(&c.kind))))
}

pub fn wire_action(id: &str, meta: Option<&ActionMeta>, validates: bool) -> Json {
    let options = meta.and_then(|m| m.action.clone()).unwrap_or_default();
    let texts = [&options.confirmation_title, &options.confirmation_message, &options.confirmation_text, &options.confirmation_denial_text];
    let positive = |n: Option<i64>| n.filter(|n| *n > 0);
    obj(json!({
        "id": id, "validationRequired": validates, "shortcut": meta.and_then(|m| m.shortcut()),
        "timeoutMillis": positive(options.timeout_millis), "idempotent": on(options.idempotent), "background": on(options.background),
        "confirmationRequired": on(options.confirmation_required), "sse": on(options.sse), "href": said(options.href.as_deref()),
        "js": said(options.js.as_deref()),
        "confirmationTexts": texts.iter().any(|t| t.is_some()).then(|| obj(json!({
            "title": texts[0], "message": texts[1], "confirmationText": texts[2], "denialText": texts[3],
        }))),
        "customEvent": (options.custom_event.is_some() || options.custom_event_detail.is_some())
            .then(|| obj(json!({"eventName": options.custom_event.clone().unwrap_or_default(), "detail": options.custom_event_detail}))),
        "restAction": meta.and_then(|m| m.rest_action.as_ref()).map(|r| obj(json!({
            "source": for_the_client(r.call().wire("POST")), "successMessage": said(r.success_message.as_deref()),
            "resultPath": said(r.result_path.as_deref()), "successRoute": said(r.success_route.as_deref()),
            "forEachSelectedRow": on(r.for_each_selected_row),
        }))),
        "offline": options.offline.as_deref().filter(|o| *o == "queue"), "busyLabel": said(options.busy_label.as_deref()),
        "modalTitle": said(options.modal_title.as_deref()),
    }))
}

/// `${` in a text that is data must not be read as an expression.
fn literal(text: &str) -> String {
    if text.contains("${") { text.replace('\\', "\\\\").replace("${", "\\${") } else { text.into() }
}

pub fn tab_title(page: &dyn Model) -> String {
    let meta = page.meta();
    page.hooks().page_title().filter(|t| !t.is_empty()).or(meta.page_title.clone()).unwrap_or_else(|| humanize(meta.name))
}

pub fn title_of(page: &dyn Model) -> String {
    let own = page.hooks().title().or_else(|| page.meta().title.clone());
    own.or_else(|| page.text().filter(|t| !t.is_empty()).map(|t| literal(&t))).unwrap_or_else(|| tab_title(page))
}

/// Whether the title is the record's own text.
pub fn titled_by_data(page: &dyn Model) -> bool {
    page.meta().title.is_none() && page.hooks().title().is_none() && page.text().is_some_and(|t| !t.is_empty())
}

/// The types of the forms inside a page, each once.
fn types_inside(page: &'static TypeMeta, out: &mut Vec<&'static TypeMeta>) {
    for nested in page.fields.iter().filter_map(FieldMeta::nested) {
        if !out.iter().any(|t| t.is(nested)) {
            out.push(nested);
            types_inside(nested, out);
        }
    }
}

/// Whether something in a drawn tree names the page (Java's SelfNamingTree).
fn names_the_page(node: &Value, depth: usize) -> bool {
    let meta = &node["metadata"];
    let said = |key: &str| meta[key].as_str().is_some_and(|s| !s.trim().is_empty());
    let own = match meta["type"].as_str() {
        Some("HeroSection" | "EntityHeader") => true,
        Some("Page" | "Form" | "Crud") => said("title"),
        Some("Text") => {
            node["id"].as_str().is_some_and(|id| id.ends_with("title")) || (matches!(meta["container"].as_str(), Some("h1" | "h2")) && said("text"))
        }
        _ => false,
    };
    // an island (a server-side component inside the tree) names only itself
    node["type"] != "ServerSide" && depth <= 6 && (own || node["children"].as_array().into_iter().flatten().any(|c| names_the_page(c, depth + 1)))
}

fn opens_with_hero(node: &Value, depth: usize) -> bool {
    depth < 6 && !node.is_null() && (node["metadata"]["type"] == "HeroSection" || opens_with_hero(&node["children"][0], depth + 1))
}

/// The page around a tree drawn by hand (Java's `withPageBars`): its bars and the header pieces the page declares, or
/// the title nothing else would draw. None when there is neither: the tree goes as it is.
fn composed_page(head: Value, tree: &[Value], titled: bool) -> Option<serde_json::Map<String, Value>> {
    let some = |v: &Value| !v.is_null() && v.as_array().is_none_or(|a| !a.is_empty());
    let hero = tree.first().is_some_and(|node| opens_with_hero(node, 0));
    let names_itself = tree.iter().any(|node| names_the_page(node, 0));
    let mut kept = serde_json::Map::new();
    for key in ["toolbar", "buttons", "subtitle", "overline", "timestamp", "peerNav", "switcher", "badges", "kpis", "banners"] {
        if some(&head[key]) && !(hero && matches!(key, "subtitle" | "overline")) {
            kept.insert(key.into(), head[key].clone());
        }
    }
    let title = (!names_itself && some(&head["title"])).then(|| head["title"].clone());
    if kept.is_empty() && !(titled && title.is_some()) {
        return None;
    }
    if let Some(title) = title {
        kept.insert("title".into(), title);
        kept.insert("titleIsText".into(), head["titleIsText"].clone());
    }
    Some(metadata("Page", Value::Object(kept)))
}

fn components(page: &dyn Model) -> impl Iterator<Item = Option<&Component>> {
    page.meta().fields.iter().map(|f| page.field(f.id).and_then(|v| v.component()))
}

pub fn page_type(page: &dyn Model) -> &str {
    if let Some(template) = &page.meta().page_template {
        return template;
    }
    let is = |c: &Option<&Component>, wire_type: &str| c.is_some_and(|c| c.wire_type() == wire_type);
    let fields: Vec<_> = components(page).collect();
    if fields.iter().any(|c| is(c, "MetricCard")) {
        "dashboard"
    } else if fields.iter().any(|c| is(c, "Button")) && fields.iter().all(Option::is_some) {
        "landing"
    } else {
        "form"
    }
}

/// Every call a screen in code makes, with what it is for: the fields' options, its rows, its data and its buttons'.
pub fn calls_of(page: &dyn Model) -> Vec<(&'static str, String, Json)> {
    let meta = page.meta();
    let mut out: Vec<_> = page.hooks().rest_calls().iter().map(|c| (c.used_for.name(), c.id.clone(), c.wire())).collect();
    out.extend(meta.rest_listing.iter().map(|r| ("rows", String::new(), r.call().wire("GET"))));
    out.extend(meta.rest_data.iter().map(|r| ("data", String::new(), r.call().wire("GET"))));
    out.extend(meta.fields.iter().filter_map(|f| Some(("options", f.id.to_string(), f.rest_options.as_ref()?.call().wire("GET")))));
    out.extend(meta.actions.iter().filter_map(|a| Some(("action", a.id.to_string(), a.rest_action.as_ref()?.call().wire("POST")))));
    out
}

impl Drawing<'_> {
    /// Whether the server makes some of the calls of a screen in code, or of the forms inside it.
    pub fn asks_the_server(&self, page: &dyn Model) -> bool {
        let sources = &self.mateu.definitions().specs.sources;
        let proxied = |page: &dyn Model| calls_of(page).iter().any(|(_, _, call)| is_proxied(&sources.resolve(call)));
        let mut inside = vec![];
        types_inside(page.meta(), &mut inside);
        proxied(page) || inside.iter().any(|nested| proxied(&*(nested.create)()))
    }

    /// Its title in the user's language. What a record says of itself is as it was written.
    pub fn title_of(&self, page: &dyn Model) -> String {
        let title = title_of(page);
        if titled_by_data(page) { title } else { self.t(&title) }
    }

    fn already_says(&self, title: &str) -> bool {
        self.titles.iter().any(|t| self.t(t).trim().eq_ignore_ascii_case(title.trim()))
    }

    /// A page drawn by hand, or by what its fields are.
    pub fn tree_of(&self, page: &dyn Model) -> Option<Component> {
        page.hooks().component().or_else(|| crate::definitions::composed(page, self.who()))
    }

    pub fn view(&self, page: &dyn Model) -> Value {
        let mut inside = self.clone();
        inside.owners = vec![page.meta()];
        inside.view_inside(page)
    }

    /// The components of a page that holds nothing else, each drawn as it is: no form to lay out. None when it has any
    /// data, or a field says how it goes in one.
    fn bare_components(&self, page: &dyn Model) -> Option<Vec<Value>> {
        let fields = &page.meta().fields;
        let bare = |f: &FieldMeta| {
            matches!(f.kind, Kind::Component)
                && f.label.is_none()
                && f.hidden.is_none()
                && f.colspan.is_none()
                && f.field_style.is_none()
                && f.div_style.is_none()
                && f.section.is_none()
                && f.tab.is_none()
                && f.panel.is_none()
                && f.content_slot.is_none()
                && !(f.widget || f.page_header || f.page_footer || f.page_avatar)
        };
        if fields.is_empty() || !fields.iter().all(bare) {
            return None;
        }
        let seen = fields.iter().filter(|f| self.visible(f));
        Some(seen.filter_map(|f| Some(self.map_component(page.field(f.id)?.component()?))).collect())
    }

    fn view_inside(&self, page: &dyn Model) -> Value {
        let (meta, hooks) = (page.meta(), page.hooks());
        let title = self.title_of(page);
        let authored = self.authored_for(page);
        let tree = if authored.is_some() { None } else { self.tree_of(page) };
        let (toolbar, buttons, header_actions) = self.page_actions(page);
        let fabs = self.fabs(meta);
        let mut actions = self.member_actions(page);
        if meta.auto_save.is_some() {
            actions.plain("*");
        }
        header_actions.0.into_iter().for_each(|a| actions.add(a));
        for fab in &fabs {
            let id = fab["actionId"].as_str().unwrap_or_default();
            actions.add(wire_action(id, meta.action(id), false));
        }
        if let Some(data) = &meta.rest_data {
            let source = for_the_client(data.call().wire("GET"));
            let rest = json!({"source": source, "resultPath": data.result_path.as_deref().unwrap_or_default()});
            actions.add(obj(json!({"id": REST_DATA, "validationRequired": false, "restAction": rest})));
        }
        if self.asks_the_server(page) || authored.is_some_and(|a| a.calls_the_server(&self.mateu.definitions().specs)) {
            actions.plain(crate::definitions::REST_FETCH);
        }
        let of_the_layout = authored.map(|a| a.action_ids()).unwrap_or_default();
        self.mateu.warn_of_unknown_actions(meta, tree.iter().chain(components(page).flatten()));
        let of_the_tree = tree.iter().flat_map(Component::action_ids).map(|id| self.mateu.action_named(&id).unwrap_or(id));
        for id in of_the_tree.chain(of_the_layout).chain(triggered(meta)) {
            if self.offered(meta, |a| a.id == id).next().is_some() {
                actions.plain(&id);
            }
        }
        let mut children = match (&tree, authored) {
            (_, Some(authored)) => vec![self.drawn_by(authored, page)],
            (Some(tree), _) => vec![self.map_component(tree)],
            _ => self.bare_components(page).unwrap_or_else(|| self.form_cards(page, false)),
        };
        if let Some(banner) = meta.welcome_banner.as_ref().filter(|_| authored.is_none()) {
            let hero = super::forms::hero(json!({
                "title": self.opt_t(said(banner.title.as_deref())).unwrap_or_else(|| title.clone()), "subtitle": self.opt_t(banner.subtitle.as_deref()),
                "image": said(banner.image.as_deref()), "centered": true, "tone": banner.tone, "overline": self.opt_t(said(banner.overline.as_deref())),
            }));
            children.insert(0, hero);
        }
        let page_type = authored.and_then(|a| a.page_type.as_deref()).unwrap_or_else(|| page_type(page));
        let page_width = meta.page_width.clone().or_else(|| hooks.page_width());
        let crumbs = || {
            let breadcrumbs = hooks.breadcrumbs().unwrap_or_else(|| meta.breadcrumbs.clone());
            breadcrumbs.iter().map(|(text, link)| json!({"text": text, "link": link})).collect::<Vec<_>>()
        };
        let head_of = || {
            json!({
                "title": (!self.island && !self.already_says(&title)).then_some(&title), "pageTitle": self.t(&tab_title(page)),
                "subtitle": self.opt_t(hooks.subtitle().or(meta.subtitle.clone()).as_deref()), "toolbar": toolbar, "buttons": buttons,
                "toc": on(meta.toc), "banners": self.banners(page), "badges": self.badges(page), "kpis": self.key_figures(page), "fabs": fabs,
                "pageType": page_type, "pageWidth": page_width, "favicon": meta.favicon, "timestamp": self.timestamp(page),
                "overline": self.opt_t(hooks.overline().or(meta.overline.clone()).as_deref()),
                "titlePlaceholder": self.opt_t(hooks.title_placeholder().or(meta.title_placeholder.clone()).as_deref()),
                "titleIsText": on(titled_by_data(page)), "noBreadcrumbs": on(meta.no_breadcrumbs), "breadcrumbs": crumbs(),
                "avatar": self.avatar(page), "header": self.blocks(page, hooks.header(), |f| f.page_header),
                "footer": self.blocks(page, hooks.footer(), |f| f.page_footer), "peerNav": hooks.peers(),
            })
        };
        let (children, style) = if authored.is_some() {
            (children, None)
        } else if tree.is_some() {
            let own = if hooks.component().is_some() { hooks.component_style() } else { meta.style.clone() };
            // its page bars and declared header pieces wrap the tree in a page; so does a title nothing else
            // would draw (the browser writes it for a dashboard, a collection and a detail page)
            let titled = page_type == "form" && !self.island && (meta.title.is_some() || hooks.title().is_some());
            match composed_page(head_of(), &children, titled) {
                Some(head) => (vec![Node::around(head).children(children).done()], own),
                None => (children, own),
            }
        } else {
            let head = metadata("Page", head_of());
            let style = if meta.compact { Some(format!("{COMPACT}{}", meta.style.as_deref().unwrap_or_default())) } else { meta.style.clone() };
            let head = Node::around(head).children(children).set("style", style).set("cssClasses", meta.css_classes.clone());
            (vec![head.done()], None)
        };
        let mut initial = self.state_of(page);
        if tree.is_some() {
            // plain values, and the page's lists of its own data (what a conversation said)
            initial.retain(|k, v| !k.starts_with('_') && !v.is_object() && (!v.is_array() || meta.field(k).is_some()));
        }
        if let Some(seal) = self.sealed(page) {
            initial.insert(SEAL.into(), seal.into());
        }
        let mut validations = if tree.is_some() { vec![] } else { self.client_validations(page) };
        if let Some(authored) = authored {
            authored.validations(&mut validations);
        }
        let mut triggers = self.triggers(meta);
        if meta.rest_data.is_some() {
            triggers.push(json!({"type": "OnLoad", "actionId": REST_DATA}));
        }
        let asks_to_leave = meta.confirm_on_navigation_if_dirty || authored.is_some_and(|a| a.asks_to_leave);
        obj(json!({
            "type": "ServerSide", "id": new_id(), "serverSideType": meta.name, "route": self.host_route, "children": children, "style": style,
            "initialData": initial, "actions": actions.0, "triggers": triggers, "emitsName": meta.emits,
            "confirmOnNavigationIfDirty": on(asks_to_leave), "rules": self.rules(page), "pageWidth": page_width,
            "pageType": page_type, "staticView": on(meta.static_view),
            "validations": validations,
        }))
        .into()
    }

    /// A page inside another one: an island with its own state.
    pub fn embedded(&self, page: &dyn Model) -> Value {
        if self.owners.iter().any(|o| o.is(page.meta())) || !access::may_open(self.who(), page.meta()) {
            return Node::new("Div", json!({})).done();
        }
        let mut inside = self.over(page);
        inside.prefix = String::new();
        inside.owners.push(page.meta());
        let mut out = inside.view_inside(page);
        if let Some(head) = out["children"].get_mut(0).and_then(|c| c.get_mut("metadata")).filter(|m| m["type"] == "Page") {
            head["noBreadcrumbs"] = true.into();
        }
        if let Some(data) = self.lookup_labels(page) {
            out["data"] = data.into();
        }
        out
    }

    /// The buttons of the header and of the foot, and what they start.
    pub(crate) fn page_actions(&self, page: &dyn Model) -> (Vec<Value>, Vec<Value>, Offered) {
        let (meta, hooks) = (page.meta(), page.hooks());
        let mut actions = Offered::default();
        if hooks.toolbar().is_some() || hooks.buttons().is_some() {
            let own = |buttons: Option<Vec<Component>>, toolbar: bool| match buttons {
                Some(buttons) => buttons.iter().map(|b| Value::from(self.supplied_button(b))).collect(),
                None => self.grouped(self.page_buttons(page, toolbar), toolbar),
            };
            let (toolbar, buttons) = (own(hooks.toolbar(), true), own(hooks.buttons(), false));
            for id in toolbar.iter().chain(&buttons).filter_map(|b| b["actionId"].as_str()) {
                if let Some(action) = self.offered(meta, |a| a.id == id).next() {
                    actions.add(wire_action(id, Some(action), false));
                }
            }
            return (toolbar, buttons, actions);
        }
        let (toolbar, buttons) = (self.page_buttons(page, true), self.page_buttons(page, false));
        for (action, _) in toolbar.iter().chain(&buttons) {
            actions.add(wire_action(action.id, Some(action), true));
        }
        for action in self.offered(meta, |a| a.for_grid().is_some()) {
            actions.add(wire_action(action.id, Some(action), false));
        }
        (self.grouped(toolbar, true), self.grouped(buttons, false), actions)
    }

    /// The actions of the fields, of the nested forms, and the ones with no button.
    pub fn member_actions(&self, page: &dyn Model) -> Offered {
        let mut out = Offered(self.nested_actions(page, 0, &mut vec![page.meta()]));
        out.0.iter_mut().for_each(|a| a["id"] = format!("{NESTED_ACTION}{}", a["id"].as_str().unwrap_or_default()).into());
        self.nested_lookups(page, "", &mut vec![page.meta()], &mut |prefix, _, f| out.plain(&format!("search-{prefix}{}", f.id)));
        for action in self.offered(page.meta(), |a| a.action.is_some() && a.button.is_none() && a.toolbar.is_none()) {
            if !page.hooks().is_hidden(action.id) {
                out.add(wire_action(action.id, Some(action), false));
            }
        }
        self.field_actions(page.meta()).0.into_iter().for_each(|a| out.add(a));
        // The row buttons of its own lists: unadvertised, the browser drops the click.
        if has_row_buttons(page.meta()) {
            out.plain("action-on-row-*");
        }
        out
    }

    /// The actions a page of another family offers besides its own.
    pub fn inner_actions(&self, page: &dyn Model) -> Vec<Json> {
        self.member_actions(page).0
    }

    fn field_actions(&self, owner: &TypeMeta) -> Offered {
        let fields: Vec<_> = owner.fields.iter().filter(|f| self.visible(f)).collect();
        let mut out = Offered::default();
        let is_list = |f: &FieldMeta| matches!(&f.kind, Kind::List(of) if !matches!(**of, Kind::Component));
        for field in fields.iter().filter(|f| is_list(f)) {
            let constrained = |c: &&FieldMeta| c.required || c.min.is_some() || c.max.is_some() || c.length.is_some() || c.pattern.is_some();
            let columns = field.row().map(|r| r.fields.iter().filter(constrained).map(|c| c.id).collect::<Vec<_>>().join(",")).unwrap_or_default();
            for suffix in LIST_ACTIONS {
                if !rows_allow(field, suffix) {
                    continue;
                }
                let validates = VALIDATING.contains(&suffix);
                out.add(obj(json!({
                    "id": format!("{}{suffix}", field.id), "validationRequired": validates,
                    "fieldsToValidate": said(Some(&columns)).filter(|_| validates),
                })));
            }
        }
        fields.iter().filter_map(|f| f.on_row_selected.as_ref()).for_each(|s| out.plain(&action_id(&s.method)));
        for field in &fields {
            field.field_action.iter().for_each(|a| out.plain(&format!("fieldaction-{}-{}", field.id, action_id(&a.method))));
        }
        fields.iter().filter(|f| is_list(f) && f.inline_editing).for_each(|f| out.plain(&format!("search-{}-*", f.id)));
        fields.iter().filter(|f| f.lookup).for_each(|f| out.plain(&format!("search-{}", f.id)));
        fields.iter().filter(|f| f.searchable).for_each(|f| out.plain(&format!("code-{}", f.id)));
        fields.iter().filter(|f| f.searchable).for_each(|f| out.plain(&format!("codesearch-{}", f.id)));
        out
    }

    fn nested_actions(&self, page: &dyn Model, depth: usize, visiting: &mut Vec<&'static TypeMeta>) -> Vec<Json> {
        let mut out = vec![];
        for field in page.meta().fields.iter().filter(|f| access::may_read(self.who(), f)) {
            let Some(value) = self.nested_value(page, field) else { continue };
            let nested = (*value).meta();
            let mut own = Offered::default();
            for action in self.offered(nested, |a| a.action.is_some()) {
                own.add(wire_action(action.id, Some(action), false));
            }
            self.field_actions(nested).0.into_iter().for_each(|a| own.add(a));
            for toolbar in [true, false] {
                let which = move |a: &ActionMeta| a.action.is_none() && if toolbar { a.toolbar.is_some() } else { a.button.is_some() };
                for action in self.offered(nested, which) {
                    own.add(wire_action(action.id, Some(action), true));
                }
            }
            self.offered(nested, |a| a.fab.is_some()).for_each(|a| own.plain(a.id));
            if depth < MAX_NESTED && !visiting.iter().any(|v| v.is(nested)) {
                visiting.push(nested);
                self.nested_actions(&*value, depth + 1, visiting).into_iter().for_each(|a| own.add(a));
                visiting.pop();
            }
            out.extend(own.0.into_iter().map(|mut a| {
                a["id"] = format!("{}-{}", field.id, a["id"].as_str().unwrap_or_default()).into();
                a
            }));
        }
        out
    }

    /// Gives `each` lookup drawn in the nested forms: its form's prefix (`supplier-`), the form and the field.
    fn nested_lookups(&self, page: &dyn Model, prefix: &str, visiting: &mut Vec<&'static TypeMeta>, each: &mut dyn FnMut(&str, &dyn Model, &FieldMeta)) {
        for field in page.meta().fields.iter().filter(|f| self.visible(f) && !page.hooks().is_hidden(f.id)) {
            let Some(value) = self.nested_value(page, field) else { continue };
            let nested = (*value).meta();
            if visiting.len() > MAX_NESTED || visiting.iter().any(|v| v.is(nested)) {
                continue;
            }
            let prefix = format!("{prefix}{}-", field.id);
            let drawn = |f: &&FieldMeta| f.lookup && self.visible(f) && !value.hooks().is_hidden(f.id);
            nested.fields.iter().filter(drawn).for_each(|f| each(&prefix, &*value, f));
            visiting.push(nested);
            self.nested_lookups(&*value, &prefix, visiting, each);
            visiting.pop();
        }
    }

    fn placed<'p>(&self, page: &'p dyn Model, which: impl Fn(&FieldMeta) -> bool) -> Vec<&'p Component> {
        let fields = page.meta().fields.iter().filter(|f| which(f) && access::may_read(self.who(), f));
        fields.filter_map(|f| page.field(f.id)?.component()).collect()
    }

    fn avatar(&self, page: &dyn Model) -> Option<Value> {
        let supplied = page.hooks().avatar();
        let mut out = self.map_component(supplied.as_ref().or_else(|| self.placed(page, |f| f.page_avatar).first().copied())?);
        out["style"] = format!("{};width: 4rem;height: 4rem;", out["style"].as_str().unwrap_or_default()).into();
        Some(out)
    }

    fn blocks(&self, page: &dyn Model, supplied: Option<Vec<Component>>, which: impl Fn(&FieldMeta) -> bool) -> Option<Vec<Value>> {
        let out: Vec<_> = match &supplied {
            Some(blocks) => blocks.iter().map(|b| self.map_component(b)).collect(),
            None => self.placed(page, which).into_iter().map(|b| self.map_component(b)).collect(),
        };
        (!out.is_empty()).then_some(out)
    }

    /// The texts of the values the lookups hold, those of the nested forms by their whole ids.
    pub fn lookup_labels(&self, page: &dyn Model) -> Option<Json> {
        let mut out = Json::new();
        self.labels_of(page, "", page.meta().fields.iter().filter(|f| f.lookup), &mut out);
        self.nested_lookups(page, "", &mut vec![page.meta()], &mut |prefix, form, field| {
            self.labels_of(form, prefix, std::iter::once(field), &mut out);
        });
        (!out.is_empty()).then_some(out)
    }

    fn labels_of<'f>(&self, page: &dyn Model, prefix: &str, lookups: impl Iterator<Item = &'f FieldMeta>, out: &mut Json) {
        for field in lookups.filter(|f| access::may_read(self.who(), f)) {
            let value = page.field(field.id).map(|v| v.to_wire()).unwrap_or_default();
            let many = value.is_array();
            let values = value.as_array().cloned().unwrap_or_else(|| vec![value]);
            let offered = self.options(field, Some(page));
            let text = |v: &Value| v.as_str().map_or_else(|| v.to_string(), String::from);
            let label = |v: &Value| {
                let own = page.hooks().lookup_label(field.id, v);
                own.or_else(|| offered.iter().find(|o| text(&o["value"]) == text(v)).and_then(|o| o["label"].as_str().map(String::from)))
                    // in a nested form, with nothing to call it by there is no data: the control shows the id
                    .or_else(|| prefix.is_empty().then(|| text(v)))
            };
            let held = values.iter().filter(|v| !v.is_null() && **v != "");
            let options: Vec<_> = held.filter_map(|v| Some(json!({"value": text(v), "label": label(v)?}))).collect();
            if options.is_empty() {
                continue;
            }
            let label = options.iter().filter_map(|o| o["label"].as_str()).collect::<Vec<_>>().join(", ");
            let signature = if many { "xxxx" } else { &label };
            let id = format!("{prefix}{}", field.id);
            out.insert(format!("{id}-label"), label.as_str().into());
            out.insert(id, json!({"searchSignature": signature, "pageSize": 1, "pageNumber": 0, "totalElements": 1, "content": options}));
        }
    }

    /// The answer that puts `component` on the screen, with the state and the title of `page`.
    pub fn fragment(&self, page: &dyn Model, component: Value, rq: &Rq) -> Increment {
        let state = component["initialData"].as_object().filter(|s| !s.is_empty()).map(|s| flattened(s, page.meta()));
        let mut out = Increment::fragment(json!({
            "targetComponentId": rq.initiator, "component": component, "state": state, "data": self.lookup_labels(page), "action": "Replace",
        }));
        out.commands.push(json!({"targetComponentId": rq.initiator, "type": "SetWindowTitle", "data": self.title_of(page)}));
        out
    }

    /// The answer that puts the page on the screen.
    pub fn page_answer(&self, page: &dyn Model, rq: &Rq) -> Increment {
        let mut drawing = self.over(page);
        drawing.host_route = rq.consumed_route.clone().unwrap_or_else(|| "_empty".into());
        let component = drawing.view(page);
        let names_window = !self.island && (self.is_authored(page) || self.tree_of(page).is_none() || page.meta().title.is_some());
        let mut out = self.fragment(page, component, rq);
        if !names_window {
            out.commands.clear();
        }
        out.commands.extend(page.hooks().commands().iter().map(|c| c.wire(&rq.initiator)));
        out
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn an_action_of_the_code_sends_its_modal_title() {
        let titled = |title: &str| {
            let action = Some(crate::meta::ActionOptions { modal_title: Some(title.into()), ..Default::default() });
            wire_action("go", Some(&ActionMeta { action, ..Default::default() }), true)
        };
        assert_eq!(titled("Sure?")["modalTitle"], "Sure?");
        assert!(!titled("").contains_key("modalTitle"));
    }
}
