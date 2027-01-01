//! The fields of a screen, laid out: sections, zones, tabs, rows and nested forms.

use super::access;
use super::build::{Node, meta_mut, metadata, on, said, vertical};
use super::drawing::Drawing;
use super::fields::{NESTED_ACTION, stereotype};
use super::naming::{action_id, humanize};
use super::validation::is_blank;
use crate::Model;
use crate::meta::{FieldMeta, FoldoutDetail, Kind, Section, Tab, TypeMeta};
use crate::row_actions::is_row_action;
use serde_json::{Value, json};

const FOLD_WEIGHT: i64 = 16;
const FOLD_MIN_OPTIONAL: usize = 4;
const TABS_MIN_SECTIONS: usize = 5;
const TABS_WEIGHT: i64 = 30;
const DENSE_COLUMNS: i64 = 4;
const WIDE: &[&str] = &["grid", "textarea", "richText", "html", "markdown"];
const STICKY: &str = "position: sticky; top: var(--mateu-sticky-top, 0.5rem); z-index: 2;";
const CARD_BODY: &str = "flex: 1; min-width: 0; width:100%;";

/// Consecutive fields under the same `#[field(section(…))]`.
pub struct Group<'t> {
    pub section: Option<&'t Section>,
    pub fields: Vec<&'t FieldMeta>,
}

impl Group<'_> {
    fn title(&self) -> Option<&str> {
        self.section.map(|s| s.caption.as_str())
    }
}

fn same_section(a: &Section, b: &Section) -> bool {
    format!("{a:?}") == format!("{b:?}")
}

pub fn sections<'t>(fields: impl IntoIterator<Item = &'t FieldMeta>) -> Vec<Group<'t>> {
    let mut out: Vec<Group> = vec![];
    for field in fields {
        let started = out.last().and_then(|g| g.section);
        let starts = field.section.as_ref().is_some_and(|s| started.is_none_or(|t| !same_section(s, t)));
        if starts || out.is_empty() {
            out.push(Group { section: field.section.as_ref().or(started), fields: vec![] });
        }
        if let Some(group) = out.last_mut() {
            group.fields.push(field);
        }
    }
    out
}

struct TabGroup<'t> {
    name: String,
    tab: Option<&'t Tab>,
    key: Option<String>,
    fields: Vec<&'t FieldMeta>,
    /// The lists whose place is this tab.
    lists: Vec<&'t FieldMeta>,
}

fn tab_groups<'t>(fields: &[&'t FieldMeta]) -> Vec<TabGroup<'t>> {
    let mut out: Vec<TabGroup> = vec![];
    for field in fields {
        let name = field.tab.as_ref().map(|t| t.name.as_str()).map(String::from).or(out.last().map(|g| g.name.clone())).unwrap_or("Tab".into());
        if out.last().is_none_or(|g| g.name != name) {
            let key = field.tab.as_ref().and_then(|t| said(t.key.as_deref())).map(String::from);
            out.push(TabGroup { name, tab: field.tab.as_ref(), key, fields: vec![], lists: vec![] });
        }
        if let Some(group) = out.last_mut() {
            group.fields.push(field);
        }
    }
    out
}

#[derive(Default)]
struct CardOptions {
    labels_aside: bool,
    max_columns: i64,
    titled: bool,
    column_width: Option<&'static str>,
    toolbar: Vec<Value>,
    footer: Vec<Value>,
    body: Option<Value>,
}

impl Drawing<'_> {
    pub fn form_layout(&self, fields: Vec<Value>, columns: i64) -> Value {
        Node::new("FormLayout", json!({"maxColumns": columns})).children(form_rows(fields, columns)).done()
    }

    /// The whole form of a screen.
    pub fn form_cards(&self, page: &dyn Model, read_only: bool) -> Vec<Value> {
        let owner = page.meta();
        let is_record = read_only;
        let read_only = read_only || owner.read_only;
        let column_width = owner.compact.then_some("7em");
        let fields: Vec<_> = owner.fields.iter().filter(|f| self.visible(f) && (read_only || !f.version) && !is_row_action(&f.kind)).collect();
        if fields.iter().all(|f| f.section.is_none()) && fields.iter().any(|f| f.tab.is_some() || f.subresource.is_some()) {
            return vec![section_card_around(self.tabbed_body(&fields, page, read_only), None)];
        }
        let groups = sections(fields.iter().copied());
        let columns = self.form_columns(owner);
        let aside = self.labels_aside(owner, &fields, columns);
        let titled = groups.len() > 1;
        if !owner.zones.is_empty() && titled {
            return vec![self.zones(&owner.zones, &groups, page, read_only)];
        }
        if let Some(foldout) = owner.foldout_detail.as_ref().filter(|_| is_record && titled)
            && let Some(drawn) = self.foldout(foldout, &groups, page, columns)
        {
            return vec![drawn];
        }
        if owner.folded_layout && titled {
            let column = |g: &Group| {
                let options = CardOptions { labels_aside: aside, max_columns: columns, titled: true, ..CardOptions::default() };
                let card = self.section_card(g.section, self.map_fields(&g.fields, page, read_only), options);
                Node::new("Div", json!({})).children(vec![card]).style("flex: 1 1 20rem; min-width: min(20rem, 100%);").done()
            };
            let props = json!({"spacing": true, "wrap": true});
            return vec![Node::new("HorizontalLayout", props).children(groups.iter().map(column).collect()).done()];
        }
        if self.prefers_tabs(owner, &groups, read_only) {
            return vec![self.tabs_of_sections(&groups, page, read_only, columns)];
        }
        if let Some((main, folded)) = fold_plan(owner, &groups, read_only) {
            return vec![self.folded_card(&main, &folded, page, read_only, columns)];
        }
        let cards: Vec<_> = groups
            .iter()
            .map(|g| {
                let (toolbar, footer) = if titled { self.inline_triggers(&g.fields, page) } else { (vec![], vec![]) };
                let options = CardOptions {
                    labels_aside: aside,
                    max_columns: section_columns(g.section, columns),
                    titled,
                    column_width,
                    toolbar,
                    footer,
                    body: self.tabbed_section(&g.fields, page, read_only),
                };
                self.section_card(g.section, self.map_fields(&g.fields, page, read_only), options)
            })
            .collect();
        if titled { vec![Node::new("VerticalLayout", json!({"spacing": true})).children(cards).style("width: 100%;").done()] } else { cards }
    }

    /// A record to be read: an overview, and a panel for each of the other sections that say something.
    fn foldout(&self, foldout: &FoldoutDetail, groups: &[Group], page: &dyn Model, columns: i64) -> Option<Value> {
        let says = |f: &&FieldMeta| {
            page.field(f.id)
                .is_some_and(|v| v.model().is_some() || v.component().is_some() || v.rows().is_some_and(|r| !r.is_empty()) || !is_blank(&v.to_wire()))
        };
        let shown: Vec<_> = groups.iter().map(|g| Group { section: g.section, fields: g.fields.iter().copied().filter(says).collect() }).collect();
        let shown: Vec<_> = shown.iter().filter(|g| !g.fields.is_empty()).collect();
        let named = |title: &String| (0..shown.len()).filter(|i| shown[*i].title() == Some(title)).collect::<Vec<_>>();
        let overview: Vec<usize> = if foldout.overview.is_empty() { vec![0] } else { foldout.overview.iter().flat_map(named).collect() };
        shown.first()?;
        let mut head = vec![];
        for group in overview.iter().map(|i| shown[*i]) {
            if let Some(title) = said(group.title()).filter(|_| overview.len() > 1) {
                head.push(Node::new("Text", json!({"text": self.t(title), "container": "h5"})).style("margin: 0.5rem 0 0 0;").done());
            }
            let mut fields = self.map_fields(&group.fields, page, true);
            fields.iter_mut().for_each(|f| shown_as("propertyRow", f));
            let list = Node::new("VerticalLayout", json!({"horizontalAlignment": "STRETCH"})).children(fields).style("width: 100%;").done();
            head.push(vertical(vec![list]));
        }
        let slotted = |mut part: Value, slot: String| {
            part["slot"] = slot.into();
            part
        };
        let mut children = vec![slotted(stacked(head), "overview".into())];
        let mut panels = vec![];
        for group in shown.iter().enumerate().filter(|(i, _)| !overview.contains(i)).map(|(_, g)| g) {
            let (toolbar, footer) = self.inline_triggers(&group.fields, page);
            let mut content = vec![vertical(vec![self.form_layout(self.map_fields(&group.fields, page, true), columns)])];
            let row = |buttons| Node::new("HorizontalLayout", json!({})).children(buttons).style("justify-content: flex-end; width: 100%;").done();
            if !toolbar.is_empty() {
                content.insert(0, row(toolbar));
            }
            if !footer.is_empty() {
                content.push(row(footer));
            }
            children.push(slotted(stacked(content), format!("panel-{}", panels.len())));
            panels.push(json!({
                "title": self.opt_t(group.title()), "open": !group.title().is_some_and(|t| foldout.folded.iter().any(|f| f == t)),
                "width": panel_width(group),
            }));
        }
        let props = json!({"panels": panels, "orientation": foldout.orientation.as_deref().unwrap_or("vertical")});
        Some(Node::new("FoldoutLayout", props).id("_foldout").children(children).done())
    }

    fn tabbed_section(&self, fields: &[&FieldMeta], page: &dyn Model, read_only: bool) -> Option<Value> {
        fields.iter().any(|f| f.tab.is_some() || f.subresource.is_some()).then(|| stacked(self.tabbed_body(fields, page, read_only)))
    }

    /// The fields before the first tab, then the tabs.
    fn tabbed_body(&self, fields: &[&FieldMeta], page: &dyn Model, read_only: bool) -> Vec<Value> {
        let (mut lists, fields): (Vec<_>, Vec<_>) = fields.iter().copied().partition(|f| f.subresource.is_some() && f.embedded_list().is_some());
        lists.retain(|f| self.offers_list(f) && !page.hooks().is_hidden(f.id));
        let first = fields.iter().position(|f| f.tab.is_some()).unwrap_or(fields.len());
        let (loose, tabbed) = fields.split_at(first);
        let mut out = vec![];
        if !loose.is_empty() {
            out.push(self.form_layout(self.map_fields(loose, page, read_only), self.form_columns(page.meta())));
        }
        let mut groups = tab_groups(tabbed);
        for list in lists {
            let (key, name) = self.tab_of_list(list);
            let is_it = |g: &TabGroup| g.key.as_ref() == Some(&key) || g.name.eq_ignore_ascii_case(&name);
            let there = groups.iter().position(is_it).unwrap_or_else(|| {
                groups.push(TabGroup { name, tab: None, key: Some(key), fields: vec![], lists: vec![] });
                groups.len() - 1
            });
            groups[there].lists.push(list);
        }
        groups.iter_mut().for_each(|g| g.lists.sort_by_key(|f| f.subresource.as_ref().map(|s| s.order)));
        groups.retain(|g| self.mateu.shows(g.tab.and_then(|t| t.show.as_deref())));
        if !groups.is_empty() {
            out.push(self.tabs(groups, page, read_only));
        }
        out
    }

    fn tabs(&self, groups: Vec<TabGroup>, page: &dyn Model, read_only: bool) -> Value {
        let columns = self.form_columns(page.meta());
        let keys: Vec<_> = groups.iter().map(|g| g.key.clone()).collect();
        let routed = self.routed_tab(&keys.iter().map(Option::as_deref).collect::<Vec<_>>());
        let hooks = page.hooks();
        let tone = |name: &str| hooks.tone_of(name).filter(|t| t != "none");
        let tabs = groups.iter().map(|g| {
            let (key, label) = (g.key.clone(), self.t(&g.name));
            let lazy = g.fields.iter().any(|f| f.tab.as_ref().is_some_and(|t| t.load.as_deref() == Some("ON_OPEN")));
            // The nested forms of a tab that loads when it opens are asked for then.
            let (levels, now): (Vec<_>, Vec<_>) = g.fields.iter().partition(|f| lazy && f.nested().is_some() && !f.inline);
            let mut content = vec![];
            if !now.is_empty() || levels.is_empty() {
                let mapped = self.within_tab(key.as_deref()).map_fields(&now, page, read_only);
                let mut mapped = without_repeated_label(mapped, &label);
                let title = self.title_of(page);
                let around: &[&str] = if g.lists.len() == 1 && g.fields.is_empty() { &[&label, &title] } else { &[&title] };
                mapped.extend(g.lists.iter().filter_map(|f| self.island_of_list(f, page, around)));
                content.push(self.form_layout(mapped, columns));
            }
            content.extend(levels.iter().map(|f| self.lazy_level(f, page)));
            let active = match &routed {
                Some(routed) => Some(routed) == key.as_ref(),
                None => g.tab.is_some_and(|t| t.open),
            };
            let props = json!({
                "label": label, "active": on(active), "routeKey": key, "shortcut": g.tab.and_then(|t| said(t.shortcut.as_deref())), "lazy": on(lazy),
                "badge": self.rows_in(&g.lists), "tone": key.as_deref().and_then(tone).or_else(|| tone(&label)),
            });
            Node::new("Tab", props).children(if content.len() > 1 { vec![vertical(content)] } else { content }).done()
        });
        let props = json!({"groupRelationship": "alternative", "adaptable": on(page.meta().auto_layout)});
        Node::new("TabLayout", props).children(tabs.collect()).style("width: 100%;").done()
    }

    fn rows_in(&self, lists: &[&FieldMeta]) -> Option<String> {
        let counts: Vec<_> = lists.iter().filter_map(|f| self.counts.get(f.id)?.as_u64()).collect();
        (!counts.is_empty()).then(|| counts.iter().sum::<u64>().to_string())
    }

    /// The content of a tab that the browser asks for when it opens.
    fn lazy_level(&self, field: &FieldMeta, page: &dyn Model) -> Value {
        let Some(value) = self.nested_value(page, field) else { return Value::Null };
        let key = format!("{}{}", self.prefix, field.id);
        let route = format!("/_level/{}/{key}", page.meta().name);
        let marked = format!("{route}?_embeddedMediator=1&_lazy=1&_level=1&_hostSave={key}");
        let name = value.meta().name;
        let id = format!("_level_{key}");
        let app = Node::new(
            "App",
            json!({
                "title": "", "variant": "MEDIATOR", "route": route, "homeRoute": marked, "homeConsumedRoute": route,
                "homeServerSideType": name, "serverSideType": name, "layout": "SINGLE_SLOT", "style": "width: 100%;",
            }),
        );
        let mut initial = self.state_of(&*value);
        initial.insert("_embeddedMediator".into(), true.into());
        initial.insert("_level".into(), true.into());
        initial.insert("_hostSave".into(), key.into());
        json!({
            "type": "ServerSide", "id": id, "serverSideType": name, "route": marked, "style": "width: 100%;",
            "children": [app.id(&format!("{id}_app")).style("width: 100%;").done()], "initialData": initial, "actions": [{"id": "*"}],
        })
    }

    fn prefers_tabs(&self, owner: &TypeMeta, groups: &[Group], read_only: bool) -> bool {
        let sticky = groups.iter().any(|g| g.section.is_some_and(|s| s.sticky));
        owner.auto_layout
            && read_only
            && groups.len() >= TABS_MIN_SECTIONS
            && !sticky
            && groups.iter().map(|g| weight(owner, &g.fields)).sum::<i64>() >= TABS_WEIGHT
    }

    fn tabs_of_sections(&self, groups: &[Group], page: &dyn Model, read_only: bool, columns: i64) -> Value {
        let tab = |(i, g): (usize, &Group)| {
            let label = self.opt_t(g.title()).unwrap_or_default();
            let fields = without_repeated_label(self.map_fields(&g.fields, page, read_only), &label);
            Node::new("Tab", json!({"label": label, "active": on(i == 0)})).children(vec![self.form_layout(fields, columns)]).done()
        };
        let props = json!({"groupRelationship": "alternative", "adaptable": true});
        Node::new("TabLayout", props).id("_tabs").children(groups.iter().enumerate().map(tab).collect()).done()
    }

    fn folded_card(&self, main: &[&FieldMeta], folded: &[&FieldMeta], page: &dyn Model, read_only: bool, columns: i64) -> Value {
        let layout = |fields: &[&FieldMeta]| self.form_layout(self.map_fields(fields, page, read_only), columns);
        let panel = Node::new("AccordionPanel", json!({"label": "More options"})).children(vec![layout(folded)]).done();
        let accordion = Node::new("AccordionLayout", json!({})).children(vec![panel]).done();
        let stack = Node::new("VerticalLayout", json!({})).children(vec![layout(main), accordion]).done();
        let body = Node::new("Div", json!({})).id("fieldId").children(vec![stack]).done();
        Node::new("Card", json!({"content": body})).id("fieldId").done()
    }

    /// Sections side by side, each in the zone it names; the ones that name none go across.
    fn zones(&self, declared: &[(String, String)], groups: &[Group], page: &dyn Model, read_only: bool) -> Value {
        let card = |g: &&Group| {
            let (toolbar, footer) = self.inline_triggers(&g.fields, page);
            let options = CardOptions {
                max_columns: section_columns(g.section, 2),
                titled: true,
                toolbar,
                footer,
                body: self.tabbed_section(&g.fields, page, read_only),
                ..CardOptions::default()
            };
            self.section_card(g.section, self.map_fields(&g.fields, page, read_only), options)
        };
        let zone = |g: &Group| g.section.map_or("", |s| s.zone.trim()).to_string();
        let row = |side: &[&Group]| {
            let column = |of: Vec<&&Group>| {
                let cards = of.into_iter().map(card).collect();
                Node::new("VerticalLayout", json!({"spacing": true})).children(cards).style("min-width: 0;").done()
            };
            let (mut columns, mut tracks) = (vec![], vec![]);
            for (name, width) in declared {
                let mine: Vec<_> = side.iter().filter(|g| zone(g) == *name).collect();
                if !mine.is_empty() {
                    columns.push(column(mine));
                    tracks.push(if width.is_empty() { "1fr".into() } else { width.clone() });
                }
            }
            let rest: Vec<_> = side.iter().filter(|g| declared.iter().all(|(name, _)| zone(g) != *name)).collect();
            if !rest.is_empty() {
                columns.push(column(rest));
                tracks.push("1fr".into());
            }
            let props = json!({"gridTemplateColumns": proportional(tracks).join(" "), "gap": "2rem", "stackBelow": "40rem"});
            Node::new("ResponsiveGrid", props).children(columns).style("width: 100%; align-items: start;").done()
        };
        let mut blocks = vec![];
        let mut side: Vec<&Group> = vec![];
        for group in groups {
            if !zone(group).is_empty() {
                side.push(group);
                continue;
            }
            if !side.is_empty() {
                blocks.push(row(&std::mem::take(&mut side)));
            }
            blocks.push(card(&group));
        }
        if !side.is_empty() {
            blocks.push(row(&side));
        }
        if blocks.len() == 1 {
            return blocks.remove(0);
        }
        Node::new("VerticalLayout", json!({"spacing": true})).children(blocks).style("width: 100%;").done()
    }

    /// Fields in a card with no title.
    pub fn plain_card(&self, fields: Vec<Value>, columns: i64, labels_aside: bool) -> Value {
        self.section_card(None, fields, CardOptions { labels_aside, max_columns: columns, ..CardOptions::default() })
    }

    fn section_card(&self, section: Option<&Section>, mut fields: Vec<Value>, options: CardOptions) -> Value {
        let CardOptions { labels_aside, max_columns, mut titled, column_width, mut toolbar, mut footer, body } = options;
        let title = section.map(|s| s.caption.as_str()).filter(|t| !t.is_empty());
        if let Some(title) = title.filter(|_| titled) {
            fields = without_repeated_label(fields, &self.t(title));
        }
        let layout = |columns: i64, aside: bool, fields: Vec<Value>| {
            let props = json!({"maxColumns": columns, "labelsAside": on(aside), "columnWidth": column_width});
            Node::new("FormLayout", props).children(form_rows(fields, columns)).done()
        };
        let mut body = match (body, section) {
            (Some(body), _) => body,
            (None, Some(s)) if s.dense => {
                fields.iter_mut().for_each(|f| shown_as("propertyCell", f));
                layout(if s.columns >= 1 { s.columns } else { DENSE_COLUMNS }, false, fields)
            }
            (None, Some(s)) if s.property_list => {
                fields.iter_mut().for_each(|f| shown_as("propertyRow", f));
                Node::new("VerticalLayout", json!({"horizontalAlignment": "STRETCH"})).children(fields).style("width: 100%;").done()
            }
            _ => layout(max_columns, labels_aside, fields),
        };
        let Some(section) = section else {
            return section_card_around(vec![body], None);
        };
        if section.add_action.is_some() || section.edit_action.is_some() || section.view_more_action.is_some() {
            body = self.with_affordances(section, title, body, std::mem::take(&mut toolbar), std::mem::take(&mut footer));
            titled = false;
        }
        if section.frameless {
            let mut children = vec![];
            if let Some(title) = title.filter(|_| !toolbar.is_empty()) {
                children.push(self.title_row(title, toolbar));
            }
            children.push(body);
            if !footer.is_empty() {
                children.push(footer_row(footer));
            }
            return Node::new("Div", json!({})).children(children).style(&format!("{CARD_BODY}{}", section.style)).done();
        }
        let mut card = match title.filter(|_| titled) {
            Some(title) => {
                let inner = Node::new("VerticalLayout", json!({})).children(vec![body]).style("width: 100%;").done();
                let mut children = vec![self.title_row(title, toolbar), inner];
                if !footer.is_empty() {
                    children.push(footer_row(footer));
                }
                let style = Some(section.style.as_str()).filter(|s| !s.is_empty());
                let content = Node::new("VerticalLayout", json!({})).children(children).set("style", style).done();
                Node::new("Card", json!({"content": content})).css("mateu-section").style(CARD_BODY).done()
            }
            None => section_card_around(vec![body], Some(section)),
        };
        if section.sticky {
            let style = card["style"].as_str().unwrap_or_default();
            card["style"] = format!("{style}{STICKY}").into();
            card["cssClasses"] = "mateu-section mateu-section--sticky".into();
        }
        card
    }

    fn heading(&self, title: &str) -> Value {
        Node::new("Text", json!({"text": self.t(title), "container": "h3"})).style(" flex: 1; margin: 0;").done()
    }

    fn title_row(&self, title: &str, toolbar: Vec<Value>) -> Value {
        if toolbar.is_empty() {
            return self.heading(title);
        }
        let children = std::iter::once(self.heading(title)).chain(toolbar).collect();
        Node::new("HorizontalLayout", json!({"spacing": true})).children(children).style("align-items: center; flex-wrap: wrap; width: 100%;").done()
    }

    fn with_affordances(&self, section: &Section, title: Option<&str>, body: Value, mut top: Vec<Value>, mut bottom: Vec<Value>) -> Value {
        let button = |kind: &str, method: &Option<String>, label: &str| {
            let id = action_id(method.as_deref()?);
            let props = json!({"label": self.t(label), "actionId": id, "buttonStyle": "tertiary", "size": "small"});
            Some(Node::new("Button", props).id(&format!("{kind}-{id}")).done())
        };
        top.extend(button("section-add", &section.add_action, "Add"));
        top.extend(button("section-edit", &section.edit_action, "Edit"));
        bottom.extend(button("section-view-more", &section.view_more_action, "View more"));
        let mut children = vec![];
        if !top.is_empty() {
            let row = std::iter::once(self.heading(title.unwrap_or_default())).chain(top).collect();
            children.push(Node::new("HorizontalLayout", json!({})).children(row).style("align-items: center; flex-wrap: wrap; width: 100%;").done());
        } else if let Some(title) = title {
            children.push(self.heading(title));
        }
        children.push(body);
        if !bottom.is_empty() {
            children.push(Node::new("HorizontalLayout", json!({})).children(bottom).style("justify-content: flex-end; width: 100%;").done());
        }
        vertical(children)
    }

    /// A struct inside a screen: a card with its own actions, or its fields in place with `#[field(inline)]`.
    pub fn map_nested_form(&self, field: &FieldMeta, page: &dyn Model, read_only: bool) -> Value {
        let Some(value) = self.nested_value(page, field) else { return Value::Null };
        let nested = value.meta();
        if nested.is(page.meta()) || self.owners.iter().any(|o| o.is(nested)) {
            return Node::new("Div", json!({})).id(field.id).done();
        }
        let shut = read_only || self.shut(page, field);
        let inside = self.inside(format!("{}{}-", self.prefix, field.id), nested);
        if field.inline {
            let shut = shut || nested.read_only;
            let columns = section_columns(section_of(page.meta(), field), self.form_columns(page.meta()));
            let fields: Vec<_> = nested.fields.iter().filter(|f| self.visible(f) && (shut || !f.version)).collect();
            let body = Node::new("VerticalLayout", json!({})).children(vec![self.form_layout(inside.map_fields(&fields, &*value, shut), columns)]);
            let props = json!({"label": "", "content": body.style("width: 100%;").done(), "colspan": columns});
            return Node::new("CustomField", props).id(field.id).style("width: 100%;").done();
        }
        let actions = format!("{NESTED_ACTION}{}", inside.prefix);
        let own = |mut button: Value| {
            button["actionId"] = format!("{actions}{}", button["actionId"].as_str().unwrap_or_default()).into();
            button
        };
        let toolbar: Vec<_> = self.offered(nested, |a| a.toolbar.is_some()).map(|a| own(self.toolbar_button(a))).collect();
        let buttons: Vec<_> =
            self.offered(nested, |a| a.button.is_some() && a.toolbar.is_none() && a.for_grid().is_none()).map(|a| own(self.button(a))).collect();
        let props = json!({
            "title": self.label(Some(page), field), "level": 1, "badges": inside.badges(&*value), "toolbar": toolbar, "buttons": buttons,
        });
        let content = Node::new("Page", props).children(inside.form_cards(&*value, shut)).done();
        Node::new("Card", json!({"content": content, "variants": ["outlined"]})).id(field.id).style("width: 100%;").done()
    }

    /// The actions of the nested forms drawn in place: a section shows them around its fields.
    fn inline_triggers(&self, fields: &[&FieldMeta], page: &dyn Model) -> (Vec<Value>, Vec<Value>) {
        let (mut toolbar, mut footer) = (vec![], vec![]);
        for field in fields.iter().filter(|f| f.inline) {
            let Some(nested) = field.nested() else { continue };
            if nested.is(page.meta()) || self.owners.iter().any(|o| o.is(nested)) {
                continue;
            }
            let prefix = format!("{NESTED_ACTION}{}{}-", self.prefix, field.id);
            let small = |action: &crate::meta::ActionMeta, label: Option<&str>, style: Option<&str>| {
                let mut props = json!({
                    "label": self.t(&label.map_or_else(|| humanize(action.id), String::from)), "actionId": format!("{prefix}{}", action.id),
                    "color": "normal", "size": "small", "shortcut": action.shortcut(), "buttonStyle": style.filter(|s| *s != "none"),
                    "disabled": on(!access::may_run(self.who(), action)),
                });
                super::header::add_look(&mut props, action);
                Node::new("Button", props).done()
            };
            for action in self.offered(nested, |a| a.toolbar.is_some()) {
                let look = action.toolbar.as_ref();
                toolbar.push(small(action, look.and_then(|t| t.label.as_deref()), look.and_then(|t| t.button_style.as_deref())));
            }
            for action in self.offered(nested, |a| a.button.is_some() && a.toolbar.is_none() && a.for_grid().is_none()) {
                footer.push(small(action, action.button.as_ref().and_then(|b| b.label.as_deref()), None));
            }
        }
        (toolbar, footer)
    }
}

/// By what the section says; else wide for a list, and the wider the more fields there are.
fn panel_width(group: &Group) -> &'static str {
    let (narrow, medium, wide) = ("20rem", "28rem", "44rem");
    match group.section.and_then(|s| s.panel_width.as_deref()) {
        Some("NARROW") => narrow,
        Some("MEDIUM") => medium,
        Some("WIDE") => wide,
        _ if group.fields.iter().any(|f| matches!(f.kind, Kind::List(_) | Kind::Map | Kind::Component)) => wide,
        _ if group.fields.len() <= 4 => narrow,
        _ => medium,
    }
}

fn section_of<'t>(owner: &'t TypeMeta, field: &FieldMeta) -> Option<&'t Section> {
    sections(&owner.fields).into_iter().find(|g| g.fields.iter().any(|f| f.id == field.id))?.section
}

fn section_columns(section: Option<&Section>, columns: i64) -> i64 {
    section.map(|s| s.columns).filter(|c| *c >= 1).unwrap_or(columns)
}

fn stacked(mut parts: Vec<Value>) -> Value {
    if parts.len() == 1 { parts.remove(0) } else { vertical(parts) }
}

fn section_card_around(body: Vec<Value>, section: Option<&Section>) -> Value {
    let style = format!("width: 100%;{}", section.map_or("", |s| &s.style));
    let stack = Node::new("VerticalLayout", json!({})).children(body).style(&style).done();
    let div = Node::new("Div", json!({})).children(vec![stack]).style(CARD_BODY).done();
    Node::new("Card", json!({"content": div})).css("mateu-section").done()
}

fn footer_row(buttons: Vec<Value>) -> Value {
    Node::new("HorizontalLayout", json!({"spacing": false})).children(buttons).style("justify-content: flex-end; width: 100%;").done()
}

/// Fields in rows of `columns`, each as wide as its colspan.
pub fn form_rows(fields: Vec<Value>, columns: i64) -> Vec<Value> {
    fn flush(pending: &mut Vec<Value>, rows: &mut Vec<Value>) {
        if !pending.is_empty() {
            rows.push(Node::new("FormRow", json!({})).children(std::mem::take(pending)).done());
        }
    }
    let (mut rows, mut pending, mut used) = (vec![], vec![], 0);
    for mut field in fields {
        let Some(meta) = meta_mut(&mut field) else { continue };
        let is = |meta: &crate::component::Json, wire_type: &str| meta["type"] == wire_type;
        if is(meta, "Separator") {
            meta.insert("attributes".into(), json!({"data-colspan": columns.to_string()}));
            flush(&mut pending, &mut rows);
            used = 0;
            rows.push(Node::new("FormRow", json!({})).children(vec![field]).done());
            continue;
        }
        let mut span = meta.get("colspan").and_then(Value::as_i64).unwrap_or(1).max(1);
        let wide = meta.get("stereotype").and_then(Value::as_str).is_some_and(|s| WIDE.contains(&s));
        if columns > 1 && is(meta, "FormField") && span == 1 && wide {
            span = columns;
            meta.insert("colspan".into(), span.into());
        }
        if used + span > columns {
            flush(&mut pending, &mut rows);
            used = 0;
        }
        pending.push(field);
        used += span;
        if used >= columns {
            flush(&mut pending, &mut rows);
            used = 0;
        }
    }
    flush(&mut pending, &mut rows);
    rows
}

/// A field that only shows its value, in a list of properties or in a dense header.
fn shown_as(member: &str, field: &mut Value) {
    if let Some(meta) = meta_mut(field)
        && meta["type"] == "FormField"
        && meta["stereotype"] != "grid"
    {
        meta.insert(member.into(), true.into());
        meta.insert("readOnly".into(), true.into());
        if member == "propertyRow" {
            meta.insert("colspan".into(), 1.into());
        }
    }
}

/// A list right under a title with its own name does not say it again.
fn without_repeated_label(mut fields: Vec<Value>, title: &str) -> Vec<Value> {
    let first = fields.iter_mut().filter_map(meta_mut).find(|m| m["type"] == "FormField" || m["type"] == "TabLayout");
    if let Some(meta) = first
        && meta.get("stereotype").is_some_and(|s| s == "grid")
        && meta["label"].as_str().unwrap_or_default().trim().to_lowercase() == title.trim().to_lowercase()
        && !title.trim().is_empty()
    {
        meta.insert("label".into(), "".into());
    }
    fields
}

/// Percentages leave no room for the gap between the zones; the same numbers as fractions do.
fn proportional(tracks: Vec<String>) -> Vec<String> {
    let percent = |t: &String| t.strip_suffix('%').filter(|n| n.parse::<f64>().is_ok()).map(|n| format!("{n}fr"));
    tracks.iter().map(percent).collect::<Option<Vec<_>>>().unwrap_or(tracks)
}

fn weight(owner: &TypeMeta, fields: &[&FieldMeta]) -> i64 {
    let one = |f: &&FieldMeta| match stereotype(f, Some(owner)).as_str() {
        "textarea" | "richText" | "html" | "markdown" | "image" | "uploadableImage" => 4,
        "radio" | "checkbox" => 2,
        "grid" => 6,
        _ if matches!(f.kind, Kind::List(_) | Kind::Component) => 6,
        _ => 1,
    };
    fields.iter().map(one).sum()
}

/// The required fields, and the others behind "More options", in a long form with no sections.
fn fold_plan<'t>(owner: &TypeMeta, groups: &[Group<'t>], read_only: bool) -> Option<(Vec<&'t FieldMeta>, Vec<&'t FieldMeta>)> {
    let [group] = groups else { return None };
    if !owner.auto_layout || read_only || group.title().is_some() || weight(owner, &group.fields) <= FOLD_WEIGHT {
        return None;
    }
    let (main, folded): (Vec<_>, Vec<_>) = group.fields.iter().copied().partition(|f| f.required);
    (!main.is_empty() && folded.len() >= FOLD_MIN_OPTIONAL).then_some((main, folded))
}

/// The metadata of a hero, for a page that asks for one.
pub fn hero(props: Value) -> Value {
    Node::around(metadata("HeroSection", props)).id("welcome-banner").done()
}
