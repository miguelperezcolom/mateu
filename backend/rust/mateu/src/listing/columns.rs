//! A list drawn: its columns, its filters and its buttons.

use super::erased::Abilities;
use super::lists::LISTING_CHANGED;
use super::lists::{BULK, Served};
use super::records::SAVED_IN_DRAWER;
use super::{ListLook, Offer};
use crate::Model;
use crate::component::Json;
use crate::core::access;
use crate::core::build::{Node, metadata, new_id, obj, on, said};
use crate::core::drawing::Drawing;
use crate::core::fields::{choices, column_data_type, column_icons, column_stereotype, column_tones, value_labels};
use crate::core::header::add_look;
use crate::core::naming::humanize;
use crate::core::parts::offered_layouts;
use crate::core::view::wire_action;
use crate::definitions::{REST_FETCH, for_the_client};
use crate::meta::{ActionMeta, FieldMeta, Kind, ToneWhen, TypeMeta};
use serde_json::{Value, json};

pub const HISTORY: &str = "history";
const BOX: &str = "min-width: min(30rem, 100%); display: block;";
pub const FULL_WIDTH: &str = "width: 100%;";

fn stereotype_weight(stereotype: &str) -> Option<f64> {
    Some(match stereotype {
        "icon" => 1.0,
        "combobox" | "select" => 2.0,
        "link" => 2.5,
        "image" => 4.0,
        "html" | "richText" | "markdown" | "textarea" => 5.0,
        _ => return None,
    })
}

/// How much of the width a column asks for.
fn weight(column: &FieldMeta) -> f64 {
    const PIXELS_OF_ONE: f64 = 76.0;
    if let Some(width) = &column.column_width {
        return width.trim().to_lowercase().replace("px", "").trim().parse().map_or(3.0, |pixels: f64| pixels / PIXELS_OF_ONE);
    }
    let declared = column.stereotype.as_deref().or(column_stereotype(column)).and_then(stereotype_weight);
    declared.unwrap_or(match column.kind {
        Kind::Bool => 1.0,
        Kind::Integer => 1.5,
        Kind::DateTime => 2.5,
        Kind::Number | Kind::Date => 2.0,
        _ => 3.0,
    })
}

fn is_simple(kind: &Kind) -> bool {
    matches!(kind, Kind::Text | Kind::Integer | Kind::Number | Kind::Bool | Kind::Date | Kind::DateTime | Kind::Time | Kind::Choice(_))
}

fn tones(rules: &[ToneWhen]) -> Option<Vec<Value>> {
    let said = rules.iter().filter(|r| !r.expression.trim().is_empty() && !r.tone.trim().is_empty());
    let out: Vec<_> = said.map(|r| json!({"expression": r.expression.trim(), "tone": r.tone.trim()})).collect();
    (!out.is_empty()).then_some(out)
}

/// The column the rows are grouped by, when the caller may see it.
pub fn group_of<'t>(drawing: &Drawing, row: &'t TypeMeta) -> Option<&'t FieldMeta> {
    row.fields.iter().find(|f| f.group_by.is_some()).filter(|f| access::may_read(drawing.who(), f))
}

fn filters_layout(filters: &[Value]) -> &'static str {
    let weight = |f: &Value| {
        let by_type = || match f["dataType"].as_str().unwrap_or_default() {
            "bool" => 1.0,
            "integer" => 1.5,
            "number" | "date" | "money" => 2.0,
            "dateTime" => 2.5,
            _ => 3.0,
        };
        f["stereotype"].as_str().and_then(stereotype_weight).unwrap_or_else(by_type)
    };
    let total: f64 = filters.iter().map(weight).sum();
    match total {
        _ if filters.len() >= 6 || total > 8.0 => "drawer",
        _ if total <= 4.0 => "inline",
        _ => "popover",
    }
}

impl Served<'_> {
    /// The fields of a row the caller sees in the list.
    pub fn shown_columns<'t>(&self, drawing: &Drawing, row: &'t TypeMeta) -> impl Iterator<Item = &'t FieldMeta> {
        row.fields.iter().filter(|f| {
            let whole = f.nested().is_some() || f.row().is_some() || f.has_no_value();
            drawing.visible(f) && !f.hidden_in_list && !f.always_hidden() && !whole
        })
    }

    fn columns(&self, drawing: &Drawing, row: &TypeMeta, opens: bool) -> Vec<Value> {
        let grouped = group_of(drawing, row).is_some();
        let mut fields: Vec<&FieldMeta> = self.shown_columns(drawing, row).collect();
        // The id is already in the address of the record each row opens.
        if opens && fields.len() >= 2 {
            fields.retain(|f| f.id != "id" || f.label.is_some());
        }
        // A grid only freezes from its edges.
        fields.sort_by_key(|f| match f.frozen.as_deref() {
            Some("end") => 2,
            Some(_) => 0,
            None => 1,
        });
        fields.iter().enumerate().map(|(i, f)| self.column(drawing, f, (opens && i == 0).then_some("view"), grouped)).collect()
    }

    fn column(&self, drawing: &Drawing, column: &FieldMeta, action: Option<&str>, grouped: bool) -> Value {
        let primary = column.primary_column.as_ref();
        let data_type = if column.status.is_some() { "status" } else { column_data_type(&column.kind) };
        let stereotype = column_stereotype(column).unwrap_or("regular");
        let align = match data_type {
            "integer" | "number" => Some("end"),
            _ if stereotype == "money" => Some("end"),
            "bool" => Some("center"),
            _ => None,
        };
        let width = column.column_width.as_deref();
        let props = json!({
            "id": column.id, "label": drawing.label(None, column), "dataType": data_type, "aggregate": column.aggregate,
            "stereotype": stereotype, "captionPath": primary.and_then(|p| said(p.caption.as_deref())),
            "leadingPath": primary.and_then(|p| said(p.leading.as_deref())),
            "tooltipPath": said(column.tooltip.as_deref()).or(width.map(|_| column.id)),
            "valueLabels": value_labels(&column.kind), "actionId": action, "icons": column_icons(column), "toneWhen": column_tones(column),
            "labelPath": column.lookup.then(|| format!("{}-label", column.id)),
            "priority": column.priority.as_ref().map(|p| p.value), "identifier": column.priority.as_ref().and_then(|p| on(p.identifier)),
            "width": width, "flexGrow": width.map(|_| "0"), "line": column.line,
            "frozen": on(column.frozen.as_deref().is_some_and(|edge| edge != "end")), "frozenToEnd": on(column.frozen.as_deref() == Some("end")),
            "style": column.field_style, "resizable": true, "sortable": !grouped && is_simple(&column.kind), "autoWidth": width.is_none(),
            "align": align, "weight": weight(column),
        });
        Node::new("GridColumn", props).id(column.id).set("style", column.field_style.as_deref()).done()
    }

    fn filter(&self, drawing: &Drawing, field: &FieldMeta, data_type: &str, stereotype: &str, options: Vec<Value>) -> Value {
        let main = field.main_filter.as_ref();
        let fixed = self.params.contains_key(field.id) || self.scope.contains_key(field.id);
        metadata(
            "FormField",
            json!({
                "fieldId": field.id, "dataType": data_type, "label": drawing.label(None, field), "stereotype": stereotype, "options": options,
                "optionsColumns": 0, "mainFilter": main.map(|_| true), "foldsToChip": main.and_then(|m| on(m.folds_to_chip)), "readOnly": on(fixed),
            }),
        )
        .into()
    }

    /// Every simple field of its rows is a filter of a CRUD.
    fn row_filters(&self, drawing: &Drawing, row: &TypeMeta) -> Vec<Value> {
        let filters = row.fields.iter().filter(|f| access::may_read(drawing.who(), f) && is_simple(&f.kind) && !matches!(f.kind, Kind::Time));
        filters
            .map(|f| match f.kind {
                Kind::Choice(_) => self.filter(drawing, f, "string", "multiSelect", drawing.options(f, None)),
                Kind::Date | Kind::DateTime => self.filter(drawing, f, column_data_type(&f.kind), "dateRange", vec![]),
                Kind::Integer | Kind::Number if f.range_filter => self.filter(drawing, f, column_data_type(&f.kind), "numberRange", vec![]),
                _ => self.filter(drawing, f, column_data_type(&f.kind), "regular", vec![]),
            })
            .collect()
    }

    fn own_filters(&self, drawing: &Drawing, filters: &TypeMeta) -> Vec<Value> {
        let shown = filters.fields.iter().filter(|f| access::may_read(drawing.who(), f) && !f.has_no_value());
        shown
            .map(|f| {
                let options = if choices(&f.kind).is_empty() { vec![] } else { drawing.options(f, None) };
                let stereotype = match f.kind {
                    Kind::List(_) if !options.is_empty() => "multiSelect",
                    Kind::Choice(_) => "select",
                    Kind::Date | Kind::DateTime if f.range_filter => "dateRange",
                    Kind::Integer | Kind::Number if f.range_filter => "numberRange",
                    _ => f.stereotype.as_deref().unwrap_or("regular"),
                };
                self.filter(drawing, f, column_data_type(&f.kind), stereotype, options)
            })
            .collect()
    }

    /// The buttons that act on the selected rows, and what the browser has to know of them.
    fn bulk(&self, drawing: &Drawing, prefix: &str) -> (Vec<Value>, Vec<Value>) {
        let mut methods: Vec<&ActionMeta> = drawing.offered(self.meta, |a| a.list_toolbar_button.is_some()).collect();
        methods.sort_by_key(|a| a.toolbar.as_ref().map_or(0, |t| t.order));
        let one = |action: &&ActionMeta| {
            let marker = action.list_toolbar_button.clone().unwrap_or_default();
            let look = action.toolbar.clone().unwrap_or_default();
            let id = format!("{prefix}{}", action.id);
            let label = drawing.t(&marker.label.clone().unwrap_or_else(|| humanize(action.id)));
            let set = |value: &Option<String>| value.clone().filter(|v| v != "none");
            let needs_rows = on(marker.rows_selected_required.unwrap_or(true));
            let mut button = obj(json!({
                "type": "Button", "label": label, "actionId": id, "buttonStyle": set(&look.button_style), "color": set(&look.color),
                "size": set(&look.size), "separatorBefore": on(look.separator_before), "rowsSelectedRequired": needs_rows,
                "disabled": on(!access::may_run(drawing.who(), action)),
            }))
            .into();
            add_look(&mut button, action);
            (button, asking(&id, action, marker.confirmation_required, needs_rows))
        };
        methods.iter().map(one).unzip()
    }

    /// The whole list, as a page of its own or as the content of an island.
    pub fn draw(&self, list: &dyn Model) -> Value {
        let drawing = self.drawing();
        let (meta, facets) = (self.meta, list.facets());
        let abilities = Abilities::of(list);
        let title = drawing.title_of(list);
        let compact = on(meta.compact);
        let (row, look, own_filters, searchable, hero) = match (facets.crud, facets.listing) {
            (Some(crud), _) => (crud.row(), crud.look(), None, true, None),
            (None, Some(listing)) => (listing.row(), listing.look(), Some(listing.filters()), listing.searchable() || listing.hero().is_some(), listing.hero()),
            (None, None) => return Value::Null,
        };
        let is_crud = facets.crud.is_some();
        let records = abilities.any();
        let filters = own_filters.map_or_else(|| self.row_filters(&drawing, row), |f| self.own_filters(&drawing, f));
        let opens = abilities.view || abilities.edit;
        let (bulk, bulk_actions) = self.bulk(&drawing, if records { BULK } else { "" });
        // The list's own `#[toolbar]` methods are its page's buttons, as Java's (a bulk one wears its toolbar only as a
        // look).
        // With records they are the listing's own buttons, run as its list buttons are; what it supplies wins over them.
        let prefixed = |id: &str| if records && self.meta.actions.iter().any(|a| a.id == id) { format!("{BULK}{id}") } else { id.to_string() };
        let supplied = list.hooks().toolbar().filter(|_| records);
        let own: Vec<(String, Option<&ActionMeta>, Value)> = match &supplied {
            Some(buttons) => buttons
                .iter()
                .map(|b| {
                    let mut button = drawing.supplied_button(b);
                    let named = button.get("actionId").and_then(Value::as_str).unwrap_or_default().to_string();
                    let meta = self.meta.actions.iter().find(|a| a.id == named);
                    let id = prefixed(&named);
                    button.insert("actionId".into(), id.clone().into());
                    (id, meta, button.into())
                })
                .collect(),
            None => drawing
                .page_buttons(list, true)
                .into_iter()
                .filter(|(a, _)| a.list_toolbar_button.is_none())
                .map(|(a, mut b)| {
                    let id = prefixed(a.id);
                    b["actionId"] = id.clone().into();
                    (id, Some(a), b)
                })
                .collect(),
        };
        let mut own_actions: Vec<Value> = own.iter().map(|(id, meta, _)| wire_action(id, *meta, false).into()).collect();
        let own_buttons: Vec<Value> = own.into_iter().map(|(_, _, b)| b).collect();
        if records {
            // Its #[action] methods, by their own name (none bubbles: nothing above the list claims it here).
            let plain = self.meta.actions.iter().filter(|a| {
                a.action.is_some() && a.toolbar.is_none() && a.list_toolbar_button.is_none() && a.view_toolbar_button.is_none() && a.group_action.is_none()
            });
            own_actions.extend(plain.filter(|a| access::may_run(drawing.who(), a)).map(|a| wire_action(a.id, Some(a), false).into()));
            warn_of_what_is_not_drawn(&drawing, self.meta);
        }
        let kpis = if self.island.is_some() { vec![] } else { drawing.key_figures(list) };
        let history = facets.audited.map(|a| json!({"type": "Button", "label": drawing.t(&a.history_label()), "actionId": HISTORY}));
        let exports = self.export_buttons(list);
        let mut toolbar: Vec<_> = bulk.iter().chain(&exports).cloned().collect();
        let button = |offer: Offer, label: &str, id: &str, color: Option<&str>| {
            let props = json!({"type": "Button", "label": drawing.t(label), "actionId": id, "color": color, "disabled": on(offer == Offer::Disabled)});
            (offer != Offer::Off).then(|| Value::from(obj(props)))
        };
        toolbar.extend(button(abilities.create, "New", "new", None));
        toolbar.extend(button(abilities.remove, "Delete", "delete", Some("error")));
        if is_crud {
            toolbar.splice(0..0, history.clone());
        } else {
            toolbar.extend(history.clone());
        }
        // In the listing's own toolbar, after its list buttons, as Java draws them.
        if records {
            let at = toolbar.iter().position(|b| !bulk.contains(b)).unwrap_or(toolbar.len());
            toolbar.splice(at..at, own_buttons.clone());
        }
        let group = group_of(&drawing, row);
        let span = group.and_then(|g| g.group_by.as_ref().filter(|b| b.display.as_deref() == Some("span")).map(|b| (g, b)));
        let span_columns = span.map(|(g, by)| {
            let seen: Vec<_> = by.columns.iter().filter(|c| row.field(c).is_none_or(|f| access::may_read(drawing.who(), f))).cloned().collect();
            if seen.is_empty() { vec![g.id.to_string()] } else { seen }
        });
        let (layout, layouts) = layouts(&look, if hero.is_some() { "cards" } else { "auto" });
        let filters_layout = if records { "auto" } else { filters_layout(&filters) };
        // What the list says over its rows; an island's host draws its header itself.
        let island = self.island.is_some();
        let subtitle = (!island).then(|| drawing.opt_t(list.hooks().subtitle().or_else(|| meta.subtitle.clone()).as_deref())).flatten();
        let banners = if island { vec![] } else { drawing.banners(list) };
        // A crud's title goes up with them (a subtitle reads under its title).
        let title_on_page = records && (subtitle.as_deref().is_some_and(|s| !s.trim().is_empty()) || !banners.is_empty() || !kpis.is_empty());
        let kpis = (!kpis.is_empty()).then_some(kpis);
        let banners = (!banners.is_empty()).then_some(banners);
        let props = json!({
            "title": (records && !title_on_page && !self.hides(&title)).then_some(&title), "columns": self.columns(&drawing, row, opens), "toolbar": toolbar,
            "filters": filters, "filtersLayout": filters_layout, "searchable": searchable, "crudlType": "table",
            "canEdit": on(!is_crud && abilities.edit), // A bulk button works on the checked rows: it brings the boxes.
            "rowsSelectionEnabled": on(is_crud || abilities.remove != Offer::Off || meta.drag_rows.is_some()
                || bulk_actions.iter().any(|a| a["rowsSelectedRequired"] == true)),
            "dragType": meta.drag_rows,
            "groupActions": said_by_groups(&drawing, meta),
            "rowsSource": meta.rest_listing.as_ref().map(|r| for_the_client(r.call().wire("GET"))),
            "rowRoute": meta.rest_listing.as_ref().and_then(|r| said(r.row_route.as_deref())),
            "bulkBar": on(look.bulk_bar), "infiniteScrolling": on(look.infinite_scrolling), "gridLayout": layout, "gridLayouts": layouts, "groupBy": group.map(|g| g.id),
            "groupDisplay": span.map(|_| "span"), "groupColumns": span_columns,
            "rowStatusField": row.fields.iter().find(|f| f.row_status && access::may_read(drawing.who(), f)).map(|f| f.id),
            "rowToneWhen": tones(&row.tone_when), "compact": compact, "pageSize": self.page_size(&look).unwrap_or(10),
            "summaryPosition": row.summary.as_ref().and_then(|s| s.position.as_deref()).filter(|p| *p == "bottom"),
        });
        let grid = Node::new("Crud", props).id("crud").set("sizing", Some("fill")).style(BOX).done();
        let page_type = if hero.is_some() { "landing" } else { "collection" };
        let page = match &hero {
            Some(hero) => {
                let props =
                    json!({"title": drawing.t(&hero.title), "subtitle": drawing.opt_t(hero.subtitle.as_deref()), "image": hero.image, "centered": true});
                let head = Node::new("HeroSection", props).id("hero").done();
                Node::new("VerticalLayout", json!({"spacing": true, "horizontalAlignment": "STRETCH", "fullWidth": true})).children(vec![head, grid]).done()
            }
            None if records => {
                let shown = (title_on_page && !self.hides(&title)).then_some(&title);
                let props = json!({"title": shown, "subtitle": subtitle, "banners": banners, "kpis": kpis});
                let page = Node::new("Page", props).children(vec![grid]);
                if compact.is_some() { page.done() } else { page.style(FULL_WIDTH).done() }
            }
            None => {
                let buttons: Vec<_> = bulk.into_iter().chain(exports).chain(history.clone()).chain(own_buttons).collect();
                let shown = (!self.hides(&title)).then_some(&title);
                let props = json!({
                    "title": shown, "pageTitle": drawing.t(&humanize(meta.name)), "pageType": page_type, "toolbar": buttons,
                    "subtitle": subtitle, "banners": banners, "kpis": kpis,
                });
                Node::new("Page", props).children(vec![grid]).done()
            }
        };
        // The browser reads the rows of another server by itself: a search here would put none in their place.
        let mut triggers = if hero.is_none() && meta.rest_listing.is_none() && !look.waits_for_search {
            vec![json!({"type": "OnLoad", "actionId": "search", "times": 1})]
        } else {
            vec![]
        };
        if self.edits_in_drawer() {
            // The drawer closes saying it: only then the list has it to search again.
            triggers.push(json!({"type": "OnCustomEvent", "eventName": SAVED_IN_DRAWER, "actionId": "search", "source": "DOCUMENT"}));
        }
        if records {
            triggers.push(json!({"type": "OnCustomEvent", "eventName": LISTING_CHANGED, "actionId": "search", "source": "DOCUMENT"}));
        }
        triggers.extend(drawing.triggers(meta));
        obj(json!({
            "type": "ServerSide", "id": new_id(), "serverSideType": meta.name, "route": self.shown_at(records), "children": [page], "initialData": {},
            "actions": with_own(self.list_actions(&drawing, list, abilities, bulk_actions), own_actions), "triggers": triggers, "pageWidth": meta.page_width,
            "pageType": meta.page_template.as_deref().unwrap_or(page_type), "style": records.then_some(FULL_WIDTH),
        }))
        .into()
    }

    fn list_actions(&self, drawing: &Drawing, list: &dyn Model, abilities: Abilities, bulk: Vec<Value>) -> Vec<Value> {
        let plain = |id: &str| json!({"id": id, "validationRequired": false});
        let mut out = vec![plain("search")];
        out.extend(bulk);
        if abilities.any() {
            out.extend(on_groups(drawing, self.meta).map(|a| asking(&format!("{BULK}{}", a.id), a, false, None)));
        }
        out.extend(super::export::actions(list));
        if !abilities.any() {
            out.extend([plain("action-on-row-*"), plain("action-on-view-*")]);
        }
        if abilities.view || abilities.edit {
            out.push(plain("view"));
        }
        if abilities.create != Offer::Off {
            out.push(plain("new"));
        }
        if abilities.remove != Offer::Off {
            out.push(json!({"id": "delete", "validationRequired": false, "confirmationRequired": true, "rowsSelectedRequired": true}));
        }
        if list.facets().audited.is_some() {
            out.push(plain(HISTORY));
        }
        // The filters are fields of a type of their own, or of the records.
        let filters = list.facets().listing.map(|l| l.filters());
        let of_the_filters = filters.into_iter().chain(self.meta.records()).any(|t| drawing.asks_the_server(&*(t.create)()));
        if of_the_filters || drawing.asks_the_server(list) {
            out.push(plain(REST_FETCH));
        }
        out
    }

    /// The page size the list declares; none, when it leaves it to the framework.
    pub fn page_size(&self, look: &ListLook) -> Option<u32> {
        look.page_size.filter(|s| *s > 0).or(self.meta.page_size.filter(|s| *s > 0))
    }
}

/// The buttons of the groups the caller sees.
fn on_groups<'a>(drawing: &'a Drawing<'a>, meta: &'static TypeMeta) -> impl Iterator<Item = &'static ActionMeta> + 'a {
    drawing.offered(meta, |a| a.group_action.is_some())
}

fn said_by_groups(drawing: &Drawing, meta: &'static TypeMeta) -> Option<Vec<Value>> {
    let label = |a: &ActionMeta| drawing.t(said(a.group_action.as_deref()).map_or_else(|| humanize(a.id), String::from).as_str());
    let buttons: Vec<_> = on_groups(drawing, meta).map(|a| json!({"type": "Button", "label": label(a), "actionId": a.id})).collect();
    (!buttons.is_empty()).then_some(buttons)
}

/// The action of a button that may ask before it runs: its own flag, or a question written in `#[action]`.
pub fn asking(id: &str, action: &ActionMeta, asks: bool, needs_rows: Option<bool>) -> Value {
    let mut out: Json = wire_action(id, Some(action), false);
    if asks || out.contains_key("confirmationTexts") {
        out.insert("confirmationRequired".into(), true.into());
    }
    if needs_rows.is_some() {
        out.insert("rowsSelectedRequired".into(), true.into());
    }
    out.into()
}

fn layouts(look: &ListLook, otherwise: &str) -> (String, Option<Vec<String>>) {
    let declared = look.grid_layout.clone().filter(|l| !l.trim().is_empty());
    let offered = offered_layouts(declared.as_deref().unwrap_or(otherwise), &look.grid_layouts);
    (declared.or_else(|| offered.as_ref()?.first().cloned()).unwrap_or_else(|| otherwise.into()), offered)
}

fn with_own(mut actions: Vec<Value>, own: Vec<Value>) -> Vec<Value> {
    for action in own {
        if !actions.iter().any(|a| a["id"] == action["id"]) {
            actions.push(action);
        }
    }
    actions
}

/// Said once per listing: what a page draws and a list with records does not.
fn warn_of_what_is_not_drawn(drawing: &Drawing, meta: &'static TypeMeta) {
    for a in meta.actions.iter().filter(|a| a.button.is_some() && a.toolbar.is_none() && a.list_toolbar_button.is_none() && a.view_toolbar_button.is_none()) {
        let line = format!(
            "{}.{} is a #[button] and a listing with capabilities draws none: use #[toolbar], or #[list_toolbar_button] when it works on the selected rows",
            meta.name, a.id
        );
        drawing.mateu.warn_once(&format!("undrawn#{}#{}", meta.name, a.id), &line);
    }
    for f in meta.fields.iter().filter(|f| f.header_badge.is_some()) {
        let line = format!("{}.{} is a header_badge and a listing with capabilities draws none: use #[kpi], or implement the subtitle", meta.name, f.id);
        drawing.mateu.warn_once(&format!("undrawn#{}#{}", meta.name, f.id), &line);
    }
}
