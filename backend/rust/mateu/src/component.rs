//! The components a screen can build in code: `Text::new("Hi").size("l")`.
//!
//! The ones here are the everyday ones, with what the server adds to them. Any other component of the wire is a
//! generated type of `mateu::wire`, and is one too: `Component::from(wire::MeterDto::new().value(3.0))`.

use crate::{Model, wire};
use serde_json::{Map, Value};
use std::sync::Arc;

/// Any component, ready to be a field, a slot of another one or the answer of an action.
#[derive(Debug, Clone, Default)]
pub struct Component {
    pub(crate) wire_type: String,
    pub(crate) id: Option<String>,
    pub(crate) style: Option<String>,
    pub(crate) css_classes: Option<String>,
    pub(crate) slot: Option<String>,
    pub(crate) props: Vec<(String, Prop)>,
    pub(crate) children: Vec<Component>,
}

#[derive(Debug, Clone)]
pub(crate) enum Prop {
    Json(Value),
    Part(Box<Component>),
    Parts(Vec<Component>),
    /// Objects some of whose members are components (the panels of a foldout).
    Groups(Vec<Vec<(String, Prop)>>),
    View(Arc<dyn Model>),
}

impl Component {
    fn of(wire_type: &str) -> Self {
        Self { wire_type: wire_type.into(), ..Self::default() }
    }

    /// Another screen drawn inside this one, with its own state and actions.
    pub fn view(view: impl Model) -> Self {
        let mut out = Self::of("EmbeddedView");
        out.put("view", Prop::View(Arc::new(view)));
        out
    }

    pub(crate) fn put(&mut self, name: &str, prop: Prop) {
        match self.props.iter_mut().find(|(n, _)| n == name) {
            Some(slot) => slot.1 = prop,
            None => self.props.push((name.into(), prop)),
        }
    }

    pub(crate) fn text(&self, name: &str) -> Option<&str> {
        self.props.iter().find(|(n, _)| n == name).and_then(|(_, p)| match p {
            Prop::Json(v) => v.as_str(),
            _ => None,
        })
    }

    /// Its id, for one made from a wire type.
    pub fn id(mut self, id: impl Into<String>) -> Self {
        self.id = Some(id.into());
        self
    }

    /// Its CSS style, for one made from a wire type: `Component::from(chart).style("height: 320px")`.
    pub fn style(mut self, style: impl Into<String>) -> Self {
        self.style = Some(style.into());
        self
    }

    pub fn wire_type(&self) -> &str {
        &self.wire_type
    }

    /// This component and every one inside it, however deep.
    pub(crate) fn walk<'a>(&'a self, visit: &mut dyn FnMut(&'a Component)) {
        visit(self);
        fn prop<'a>(p: &'a Prop, visit: &mut dyn FnMut(&'a Component)) {
            match p {
                Prop::Json(_) | Prop::View(_) => {}
                Prop::Part(c) => c.walk(visit),
                Prop::Parts(list) => list.iter().for_each(|c| c.walk(visit)),
                Prop::Groups(groups) => groups.iter().flatten().for_each(|(_, p)| prop(p, visit)),
            }
        }
        self.props.iter().for_each(|(_, p)| prop(p, visit));
        self.children.iter().for_each(|c| c.walk(visit));
    }

    /// The ids of the actions this tree can start, in order.
    pub(crate) fn action_ids(&self) -> Vec<String> {
        fn json(value: &Value, out: &mut Vec<String>) {
            match value {
                Value::Array(items) => items.iter().for_each(|v| json(v, out)),
                Value::Object(members) => members.iter().for_each(|(k, v)| member(k, v, out)),
                _ => {}
            }
        }
        fn member(key: &str, value: &Value, out: &mut Vec<String>) {
            match value.as_str() {
                Some(id) if key == "actionId" || key.ends_with("ActionId") => {
                    if !id.is_empty() && !out.iter().any(|o| o == id) {
                        out.push(id.into());
                    }
                }
                _ => json(value, out),
            }
        }
        let mut out = vec![];
        self.walk(&mut |c| {
            for (name, prop) in &c.props {
                match prop {
                    Prop::Json(value) => member(name, value, &mut out),
                    Prop::Groups(groups) => {
                        for (name, prop) in groups.iter().flatten() {
                            if let Prop::Json(value) = prop {
                                member(name, value, &mut out);
                            }
                        }
                    }
                    _ => {}
                }
            }
        });
        out
    }
}

/// A value of a component's member.
pub(crate) trait IntoProp {
    fn prop(self) -> Prop;
}
macro_rules! json_props {
    ($($ty:ty)*) => {$( impl IntoProp for $ty { fn prop(self) -> Prop { Prop::Json(Value::from(self)) } } )*};
}
json_props!(String bool i64 f64 Value Vec<String> Vec<Value>);
impl IntoProp for Component {
    fn prop(self) -> Prop {
        Prop::Part(Box::new(self))
    }
}
impl IntoProp for Vec<Component> {
    fn prop(self) -> Prop {
        Prop::Parts(self)
    }
}
macro_rules! wire_props {
    ($($ty:ident)*) => {$(
        impl IntoProp for Vec<wire::$ty> {
            fn prop(self) -> Prop {
                Prop::Json(serde_json::to_value(self).unwrap_or_default())
            }
        }
    )*};
}
wire_props!(PlanningResourceDto StatusItemDto ActionPanelCategoryDto BreadcrumbDto OptionDto CalendarEventDto CalendarDayDto GanttTaskDto MenuOptionDto QueueGroupDto);

/// A list of components, whatever their types: `parts![Text::new("a"), Button::new("b", "c")]`.
#[macro_export]
macro_rules! parts {
    ($($part:expr),* $(,)?) => { ::std::vec![$($crate::Component::from($part)),*] };
}

fn camel(name: &str) -> String {
    let mut out = String::with_capacity(name.len());
    let mut up = false;
    for c in name.trim_start_matches("r#").chars() {
        if c == '_' {
            up = true;
        } else if up {
            out.extend(c.to_uppercase());
            up = false;
        } else {
            out.push(c);
        }
    }
    out
}

macro_rules! components {
    ($($(#[$doc:meta])* $name:ident($($first:ident: $first_ty:ty),*) { $($member:ident: $ty:ty,)* })*) => {$(
        $(#[$doc])*
        #[derive(Debug, Clone)]
        pub struct $name(Component);

        impl $name {
            #[allow(clippy::new_without_default)]
            pub fn new($($first: impl Into<$first_ty>),*) -> Self {
                #[allow(unused_mut)]
                let mut out = Component::of(stringify!($name));
                $(out.put(&camel(stringify!($first)), $first.into().prop());)*
                Self(out)
            }
            $(pub fn $member(mut self, value: impl Into<$ty>) -> Self {
                self.0.put(&camel(stringify!($member)), value.into().prop());
                self
            })*
            pub fn id(mut self, id: impl Into<String>) -> Self {
                self.0.id = Some(id.into());
                self
            }
            pub fn style(mut self, style: impl Into<String>) -> Self {
                self.0.style = Some(style.into());
                self
            }
            pub fn css_classes(mut self, classes: impl Into<String>) -> Self {
                self.0.css_classes = Some(classes.into());
                self
            }
            pub fn slot(mut self, slot: impl Into<String>) -> Self {
                self.0.slot = Some(slot.into());
                self
            }
            pub fn child(mut self, child: impl Into<Component>) -> Self {
                self.0.children.push(child.into());
                self
            }
        }
        impl From<$name> for Component {
            fn from(value: $name) -> Self {
                value.0
            }
        }
    )*};
}

components! {
    Text(text: String) { container: String, size: String, no_margins: bool, }
    Button(label: String, action_id: String) {
        icon: String, icon_on_left: String, icon_on_right: String, color: String, button_style: String, size: String, disabled: bool,
        parameters: Value, shortcut: String, route: String, split: bool, separator_before: bool, section: String, enabled_when: String,
        visible_when: String, disabled_reason: String, confirm: String,
    }
    VerticalLayout(content: Vec<Component>) { spacing: bool, padding: bool, horizontal_alignment: String, justification: String, }
    HorizontalLayout(content: Vec<Component>) { spacing: bool, padding: bool, vertical_alignment: String, justification: String, wrap: bool, }
    Div(content: Vec<Component>) {}
    Card(content: Component) { title: Component, subtitle: Component, header: Component, footer: Component, media: Component, variants: Vec<String>, }
    Badge(text: String) { color: String, pill: bool, }
    Anchor(text: String, url: String) { target: String, }
    Image(src: String) { alt: String, }
    Icon(icon: String) {}
    Separator() {}
    MetricCard(title: String, value: String) {
        unit: String, trend: String, trend_label: String, description: String, icon: String, action_id: String, timeframe: String,
        lower_is_better: bool,
    }
    Scoreboard(cards: Vec<Component>) {}
    HeroSection(title: String) { subtitle: String, image: String, centered: bool, tone: String, overline: String, height: String, }
    EmptyState(title: String) { icon: String, description: String, action_id: String, action_label: String, }
    Notice(text: String) {
        theme: String, icon: String, slim: bool, full_width: bool, action_label: String, action_id: String, content: Vec<Component>,
    }
    BulletedList(items: Vec<String>) {}
    StatusList(items: Vec<wire::StatusItemDto>) {}
    ActionPanel(categories: Vec<wire::ActionPanelCategoryDto>) {
        label: String, shortcut: String, max_per_category: i64, hide_unpopulated_toggle: bool, inline: bool, columns: i64,
    }
    FormField(field_id: String) {
        label: String, data_type: String, stereotype: String, required: bool, read_only: bool, placeholder: String, description: String,
        autofocus: bool, step: f64, slider_min: i64, slider_max: i64, options: Vec<wire::OptionDto>, colspan: i64, initial_value: Value, options_columns: i64,
        options_source: Value,
    }
    /// With `bind`, the state path of a nested form that its fields edit; the drawer then brings Cancel and Apply.
    Drawer(header_title: String, content: Component) {
        subtitle: String, header: Component, footer: Component, position: String, width: String, size: String, maximizable: bool,
        collapsible: bool, modeless: bool, no_padding: bool, initial_data: Value, bind: String,
    }
    /// With `bind`, the state path of a nested form that its fields edit; the dialog then brings Cancel and Apply.
    Dialog(header_title: String, content: Component) {
        header: Component, footer: Component, width: String, height: String, top: String, left: String, draggable: bool, resizable: bool,
        modeless: bool, no_padding: bool, close_button_on_header: bool, bind: String,
    }
    /// A place to drop the rows of a list with `drag_rows = "…"`. The rows of the type it accepts run the action, with
    /// `_draggedIds` and `_dragType` besides its parameters: the ids come from the browser, to be checked as any other input.
    DropZone(accept: String, action_id: String) { title: String, subtitle: String, parameters: Value, content: Vec<Component>, }
    Avatar(name: String) { abbreviation: String, image: String, }
    DashboardPanel(title: String, content: Component) { subtitle: String, col_span: i64, row_span: i64, }
    ResponsiveGrid(content: Vec<Component>) { columns: Vec<String>, gap: String, stack_below: String, reorderable: bool, }
    Form(title: String) { subtitle: String, toolbar: Vec<Component>, buttons: Vec<Component>, content: Vec<Component>, }
    Breadcrumbs(breadcrumbs: Vec<wire::BreadcrumbDto>) { current_item_text: String, }
    Notification(title: String, text: String) { duration: i64, position: String, }
    Element(name: String) { attributes: Value, on: Value, content: String, }
    Tooltip(text: String, wrapped: Component) {}
    Details(summary: Component, content: Component) { opened: bool, }
    /// Two panes with a draggable splitter. `master_width` is the width the master starts with (`"18rem"`);
    /// `master_label` says what the master is: with it, where there is no room for both, the master folds behind a button
    /// with that name.
    SplitLayout(master: Component, detail: Component) { orientation: String, variant: String, master_width: String, master_label: String, }
    ConfirmDialog(header: String) {
        content: Component, can_cancel: bool, can_reject: bool, confirm_text: String, cancel_text: String, reject_text: String,
        confirm_action_id: String, cancel_action_id: String, reject_action_id: String, opened_condition: String,
    }
    TabLayout(tabs: Vec<Component>) { orientation: String, variant: String, group_relationship: String, adaptable: bool, }
    Tab(label: String, content: Vec<Component>) { active: bool, badge: String, tone: String, shortcut: String, route_key: String, }
    FoldoutLayout(overview: Component) {
        header_title: String, badges: Vec<String>, orientation: String, navigation: Value, overview_edit_action_id: String,
    }
    TaskQueue(groups: Vec<wire::QueueGroupDto>) { action_id: String, }
    Calendar(month: String) {
        events: Vec<wire::CalendarEventDto>, view: String, views: Vec<String>, days: Vec<wire::CalendarDayDto>, day_action_id: String,
        rolling_days: i64, past_days: i64, view_action_id: String,
    }
    Gantt(tasks: Vec<wire::GanttTaskDto>) { on_task_selection_action_id: String, }
    /// Resources (rooms, vehicles, people) by days, or, with `slot_minutes`, against the hours of a day (`day_start` to
    /// `day_end`, `"06:00"`): the actions are then told local dates and times (`2027-01-04T08:30`).
    PlanningBoard(from: String) {
        to: String, resources: Vec<wire::PlanningResourceDto>, blocks: Vec<PlanningBlock>, attribute_columns: Vec<String>,
        move_action_id: String, resize_action_id: String, open_action_id: String, select_action_id: String,
        range_select_action_id: String, slot_minutes: i64, day_start: String, day_end: String,
    }
    Container(content: Component) {}
    FullWidth(content: Component) {}
    Scroller(content: Component) {}
    FormItem(content: Vec<Component>) {}
    FormSubSection(title: String, content: Vec<Component>) {}
    MasterDetailLayout(master: Component, detail: Component) { orientation: String, variant: String, }
    CarouselLayout(content: Vec<Component>) { auto: bool, duration: i64, dots: bool, r#loop: bool, }
    BoardLayout(rows: Vec<Component>) {}
    BoardLayoutRow(content: Vec<Component>) {}
    BoardLayoutItem(content: Component) { board_cols: i64, }
    ContextMenu(menu: Vec<wire::MenuOptionDto>, wrapped: Component) { activate_on_left_click: bool, }
    Directory(menu: Vec<wire::MenuOptionDto>) {}
    MenuBar(options: Vec<wire::MenuOptionDto>) {}
    GridColumn(label: String) {
        data_type: String, stereotype: String, width: String, align: String, sortable: bool, frozen: bool, action_id: String,
    }
    GridGroupColumn(label: String, columns: Vec<Component>) {}
    Grid(content: Vec<Component>) { page: Value, tree: bool, expanded: bool, row_stripes: bool, compact: bool, no_border: bool, wrap_cell_content: bool, }
    VirtualList(items: Vec<Component>) { total_elements: i64, }
    Chat(sse_url: String) { upload_url: String, }
    /// A conversation. With an `input` it is a whole conversation panel: it takes the height left on the page, the
    /// messages scroll inside it and the box is always at the bottom.
    MessageList(items: Messages) { input: Component, empty_text: String, }
    /// Where a message is written: sending runs the action with the text as the `message` parameter. Each new `text`
    /// replaces what is written in the box, for the person to go on from.
    MessageInput(action_id: String) { placeholder: String, attachments: bool, busy: bool, stop_action_id: String, text: String, }
    /// A piece of code as it is written: monospaced, in colour, with a Copy button; a `${…}` in it is code. With
    /// `before` it shows what changed from that text to `code`; with a `line_action_id` each line's number runs that
    /// action with `_line` and `_endLine`, the same line; with Shift, the range from the last line picked (and, in a
    /// difference, `_side`). `first_line` numbers the first line (0 reads as 1). `side_by_side` puts the two texts of
    /// a difference in two columns when there is room; `notes` are drawn under their lines.
    Code(code: String) {
        language: String, file_name: String, before: String, line_numbers: bool, first_line: i64, wrap_lines: bool, line_action_id: String,
        side_by_side: bool, notes: Notes,
    }
    NotFound(title: String) { message: String, back_route: String, back_label: String, }
    CookieConsent(message: String) {
        dismiss: String, learn_more: String, learn_more_link: String, position: String, cookie_name: String,
    }
    FormEditor(value: String) {}
    Workflow(value: String) {}
    /// A listing drawn by hand, over rows a data source or an action brings.
    Listing(id: String) {
        title: String, subtitle: String, columns: Vec<Value>, listing_type: String, searchable: bool, page_size: i64, size: i64,
        initial_page: i64, grid_layout: String, grid_layouts: Vec<String>, toolbar: Vec<Component>, group_actions: Vec<Component>,
        header: Vec<Component>, footer: Vec<Component>, pre_search: Vec<Component>, rows_source: Value, row_route: String,
        detail_path: String, use_button_for_detail: bool, lazy_column_rendering: bool, lazy_loading: bool, infinite_scrolling: bool,
        vaadin_grid_cell_background: String, vaadin_grid_cell_padding: String, on_row_selection_changed_action_id: String,
        content_height: String, search_on_enter: bool, auto_focus_on_search_text: bool, group_by: String, group_display: String,
        group_columns: Vec<String>, row_status_field: String, drag_type: String, rows_selection_enabled: bool, row_tone_when: Vec<Value>,
        summary_position: String, filters_layout: String, multiple_row_selection_enabled: bool,
    }
}

/// A block of a `PlanningBoard`: `start` to `end` (ISO dates, inclusive) on a resource. In a board by hours it also says
/// `start_time` and `end_time` (`"08:10"`), which travel inside `start` and `end`; without `end` it ends the day it starts.
#[derive(Debug, Clone, Default)]
pub struct PlanningBlock {
    block: wire::PlanningBlockDto,
    start: String,
    end: Option<String>,
    start_time: Option<String>,
    end_time: Option<String>,
}

impl PlanningBlock {
    pub fn new(id: impl Into<String>, resource_id: impl Into<String>, start: impl Into<String>) -> Self {
        let block = wire::PlanningBlockDto::new().id(id.into()).resource_id(resource_id.into());
        Self { block, start: start.into(), ..Self::default() }
    }
    pub fn end(mut self, date: impl Into<String>) -> Self {
        self.end = Some(date.into());
        self
    }
    pub fn start_time(mut self, time: impl Into<String>) -> Self {
        self.start_time = Some(time.into());
        self
    }
    pub fn end_time(mut self, time: impl Into<String>) -> Self {
        self.end_time = Some(time.into());
        self
    }
    pub fn label(mut self, label: impl Into<String>) -> Self {
        self.block = self.block.label(label.into());
        self
    }
    pub fn summary(mut self, summary: impl Into<String>) -> Self {
        self.block = self.block.summary(summary.into());
        self
    }
    pub fn color(mut self, color: impl Into<String>) -> Self {
        self.block = self.block.color(color.into());
        self
    }
    pub fn status(mut self, status: impl Into<String>) -> Self {
        self.block = self.block.status(status.into());
        self
    }
    pub fn icon(mut self, icon: impl Into<String>) -> Self {
        self.block = self.block.icon(icon.into());
        self
    }
    fn dto(self) -> wire::PlanningBlockDto {
        let moment = |date: String, time: Option<String>| match time {
            Some(time) => format!("{date}T{}", time.chars().take(5).collect::<String>()),
            None => date,
        };
        let end = self.end.or_else(|| self.end_time.is_some().then(|| self.start.clone()));
        let block = self.block.start(moment(self.start, self.start_time));
        match end {
            Some(end) => block.end(moment(end, self.end_time)),
            None => block,
        }
    }
}

impl IntoProp for Vec<PlanningBlock> {
    fn prop(self) -> Prop {
        Prop::Json(serde_json::to_value(self.into_iter().map(PlanningBlock::dto).collect::<Vec<_>>()).unwrap_or_default())
    }
}

/// A panel of a `FoldoutLayout`.
#[derive(Debug, Clone, Default)]
pub struct FoldoutPanel(Vec<(String, Prop)>);

impl FoldoutPanel {
    pub fn new(title: impl Into<String>, content: impl Into<Component>) -> Self {
        Self(vec![("title".into(), title.into().prop()), ("content".into(), content.into().prop())])
    }
    fn with(mut self, name: &str, prop: Prop) -> Self {
        self.0.push((name.into(), prop));
        self
    }
    pub fn subtitle(self, text: impl Into<String>) -> Self {
        self.with("subtitle", text.into().prop())
    }
    pub fn icon(self, icon: impl Into<String>) -> Self {
        self.with("icon", icon.into().prop())
    }
    pub fn width(self, width: impl Into<String>) -> Self {
        self.with("width", width.into().prop())
    }
    pub fn summary(self, summary: impl Into<Component>) -> Self {
        self.with("summary", summary.into().prop())
    }
    pub fn closed(self) -> Self {
        self.with("open", false.prop())
    }
    pub fn auto_open(self) -> Self {
        self.with("autoOpen", true.prop())
    }
}

impl FoldoutLayout {
    pub fn panels(mut self, panels: Vec<FoldoutPanel>) -> Self {
        self.0.put("panels", Prop::Groups(panels.into_iter().map(|p| p.0).collect()));
        self
    }
}

/// A message of a `MessageList`; its text is Markdown.
#[derive(Debug, Clone, Default)]
pub struct MessageListItem(Vec<(String, Prop)>);

impl MessageListItem {
    pub fn new(text: impl Into<String>, user_name: impl Into<String>) -> Self {
        Self(vec![("text".into(), text.into().prop()), ("userName".into(), user_name.into().prop())])
    }
    fn with(mut self, name: &str, prop: Prop) -> Self {
        self.0.retain(|(n, _)| n != name);
        self.0.push((name.into(), prop));
        self
    }
    // what is off says nothing
    fn flag(mut self, name: &str, on: bool) -> Self {
        self.0.retain(|(n, _)| n != name);
        if on { self.with(name, true.prop()) } else { self }
    }
    /// Tells a message from the rest when the list is drawn again.
    pub fn id(self, id: impl Into<String>) -> Self {
        self.with("id", id.into().prop())
    }
    /// On the side of whoever is reading.
    pub fn mine(self, mine: bool) -> Self {
        self.flag("mine", mine)
    }
    /// It is still being written: its text takes the page's values (`${state.answer}`).
    pub fn writing(self, writing: bool) -> Self {
        self.flag("writing", writing)
    }
    pub fn time(self, time: impl Into<String>) -> Self {
        self.with("time", time.into().prop())
    }
    pub fn user_img(self, url: impl Into<String>) -> Self {
        self.with("userImg", url.into().prop())
    }
    pub fn user_abbr(self, abbr: impl Into<String>) -> Self {
        self.with("userAbbr", abbr.into().prop())
    }
    pub fn user_color_index(self, index: i64) -> Self {
        self.with("userColorIndex", index.prop())
    }
    /// What it holds under its text: a chart, a form, a permission to give.
    pub fn content(self, content: Vec<Component>) -> Self {
        if content.is_empty() { self } else { self.with("content", content.prop()) }
    }
    /// What can be done with it: small buttons below it.
    pub fn actions(self, actions: Vec<Component>) -> Self {
        if actions.is_empty() { self } else { self.with("actions", actions.prop()) }
    }
}

/// The messages of a `MessageList`.
#[derive(Debug, Clone, Default)]
pub struct Messages(Vec<Vec<(String, Prop)>>);

impl From<Vec<MessageListItem>> for Messages {
    fn from(items: Vec<MessageListItem>) -> Self {
        Self(items.into_iter().map(|i| i.0).collect())
    }
}
impl From<Vec<wire::MessageListItemDto>> for Messages {
    fn from(items: Vec<wire::MessageListItemDto>) -> Self {
        let members = |item: wire::MessageListItemDto| match serde_json::to_value(item) {
            Ok(Value::Object(members)) => members.into_iter().filter(|(_, v)| !v.is_null()).map(|(n, v)| (n, Prop::Json(v))).collect(),
            _ => vec![],
        };
        Self(items.into_iter().map(members).collect())
    }
}
impl IntoProp for Messages {
    fn prop(self) -> Prop {
        Prop::Groups(self.0)
    }
}

/// Something about some lines of a [`Code`], drawn under the last one of them: its `content` is any component (a
/// discussion, a form with its buttons), whose fields and actions are the page's. Without it the lines are only
/// marked.
#[derive(Debug, Clone)]
pub struct CodeNote(Vec<(String, Prop)>);

impl CodeNote {
    pub fn new(line: i64) -> Self {
        Self(vec![("line".into(), line.prop())])
    }
    fn with(mut self, name: &str, prop: Option<Prop>) -> Self {
        self.0.retain(|(n, _)| n != name);
        self.0.extend(prop.map(|p| (name.into(), p)));
        self
    }
    /// The last line it is about, when it is more than one.
    pub fn end_line(self, end_line: i64) -> Self {
        let line = self.0.first().and_then(|(_, p)| match p {
            Prop::Json(value) => value.as_i64(),
            _ => None,
        });
        self.with("endLine", (end_line > 0 && Some(end_line) != line).then(|| end_line.prop()))
    }
    /// In a difference, whose numbers they are: `before` or `after`.
    pub fn side(self, side: impl Into<String>) -> Self {
        let side = side.into();
        self.with("side", (!side.is_empty()).then(|| side.prop()))
    }
    pub fn content(self, content: impl Into<Component>) -> Self {
        self.with("content", Some(content.into().prop()))
    }
}

/// The notes of a [`Code`].
#[derive(Debug, Clone, Default)]
pub struct Notes(Vec<Vec<(String, Prop)>>);

impl From<Vec<CodeNote>> for Notes {
    fn from(notes: Vec<CodeNote>) -> Self {
        Self(notes.into_iter().map(|n| n.0).collect())
    }
}
impl IntoProp for Notes {
    fn prop(self) -> Prop {
        Prop::Groups(self.0)
    }
}

/// What a button group holds: buttons, sections with a heading, separators.
#[derive(Debug, Clone)]
pub enum ActionItem {
    Button(Button),
    Section(String, Vec<ActionItem>),
    Separator,
}

impl From<Button> for ActionItem {
    fn from(button: Button) -> Self {
        Self::Button(button)
    }
}

impl ActionItem {
    pub fn section(label: impl Into<String>, items: impl IntoIterator<Item = impl Into<ActionItem>>) -> Self {
        Self::Section(label.into(), items.into_iter().map(Into::into).collect())
    }

    fn flatten(items: Vec<ActionItem>, section: Option<&str>, separator: &mut bool, out: &mut Vec<Component>) {
        for item in items {
            match item {
                Self::Separator => *separator = true,
                Self::Section(label, items) => Self::flatten(items, Some(&label), separator, out),
                Self::Button(mut button) => {
                    if let Some(section) = section {
                        button = button.section(section);
                    }
                    if std::mem::take(separator) {
                        button = button.separator_before(true);
                    }
                    out.push(button.0);
                }
            }
        }
    }
}

impl Button {
    /// A main action with others behind its arrow.
    pub fn split_with(mut self, rest: impl IntoIterator<Item = impl Into<ActionItem>>) -> Self {
        let mut children = vec![];
        ActionItem::flatten(rest.into_iter().map(Into::into).collect(), None, &mut false, &mut children);
        self.0.put("children", Prop::Parts(children));
        self.split(true)
    }

    /// A button that opens a menu of actions.
    pub fn group(label: impl Into<String>, items: impl IntoIterator<Item = impl Into<ActionItem>>) -> Self {
        let mut out = Self(Component::of("Button"));
        out.0.put("label", label.into().prop());
        let mut children = vec![];
        ActionItem::flatten(items.into_iter().map(Into::into).collect(), None, &mut false, &mut children);
        out.0.put("children", Prop::Parts(children));
        out
    }
}

/// Any component of the wire, by its generated type.
impl<T: Into<wire::ComponentMetadataDto>> From<T> for Component {
    fn from(metadata: T) -> Self {
        let mut out = Self::default();
        if let Ok(Value::Object(members)) = serde_json::to_value(metadata.into()) {
            for (name, value) in members {
                if name == "type" {
                    out.wire_type = value.as_str().unwrap_or_default().into();
                } else {
                    out.props.push((name, Prop::Json(value)));
                }
            }
        }
        out
    }
}

pub(crate) type Json = Map<String, Value>;
