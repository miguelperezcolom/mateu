//! What the macros write down about a type: the only description of a screen the core reads.
//!
//! The options of `#[ui]`, `#[model]`, `#[field]` and the method attributes are the members of these structs,
//! with the same names.

use crate::Model;
use serde_json::Value;
use std::sync::OnceLock;

/// How a value is edited and written on the wire.
#[derive(Debug, Clone)]
pub enum Kind {
    Text,
    Bool,
    Integer,
    Number,
    Date,
    DateTime,
    Time,
    Choice(&'static [Choice]),
    List(Box<Kind>),
    /// A nested form, or the rows of a list.
    Model(Describe),
    /// Texts by key (a multilingual field).
    Map,
    Component,
    Json,
    /// A `Bar`: a block on a scale, in a list.
    Bar,
    /// A `ColumnAction`: a button of the row.
    ColumnAction,
    /// A `ColumnActionGroup`: the menu of the row.
    ColumnActionGroup,
}

pub type Describe = fn() -> &'static TypeMeta;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Choice {
    pub value: &'static str,
    pub label: Option<&'static str>,
}

/// A `#[ui]` or `#[model]` struct.
#[derive(Debug)]
pub struct TypeMeta {
    pub name: &'static str,
    /// The name with its module, for the messages.
    pub path: &'static str,
    pub create: fn() -> Box<dyn Model>,
    pub fields: Vec<FieldMeta>,
    pub actions: Vec<ActionMeta>,
    /// It implements `Display`: with no title of its own, that text is the title.
    pub says_its_name: bool,
    pub route: Option<String>,
    pub title: Option<String>,
    pub page_title: Option<String>,
    pub subtitle: Option<String>,
    pub overline: Option<String>,
    pub title_placeholder: Option<String>,
    pub logo: Option<String>,
    pub favicon: Option<String>,
    pub style: Option<String>,
    pub css_classes: Option<String>,
    pub page_width: Option<String>,
    pub page_template: Option<String>,
    pub level: Option<String>,
    pub emits: Option<String>,
    pub page_size: Option<u32>,
    pub compact: bool,
    pub toc: bool,
    pub static_view: bool,
    pub auto_layout: bool,
    pub folded_layout: bool,
    pub confirm_on_navigation_if_dirty: bool,
    pub no_breadcrumbs: bool,
    pub drawer_closed: bool,
    /// Of a list: its records are created and changed in a drawer over it, not in a page.
    pub edit_in_drawer: bool,
    /// Of a `Crud`: the form of a record is beside the list, which goes on working.
    pub split_crud: bool,
    /// Of a list: its rows can be dragged to a `DropZone` that accepts this type.
    pub drag_rows: Option<String>,
    /// Of a `List`: another server has its rows, and `search` is not asked.
    pub rest_listing: Option<RestListing>,
    /// Of a form: another server has its values.
    pub rest_data: Option<RestData>,
    pub read_only: bool,
    pub plain_text: bool,
    pub app: Option<App>,
    pub auto_save: Option<AutoSave>,
    pub form_layout: Option<FormLayout>,
    pub foldout_detail: Option<FoldoutDetail>,
    pub record_page: Option<RecordPage>,
    pub welcome_banner: Option<WelcomeBanner>,
    pub wizard: Option<WizardLook>,
    pub zones: Vec<(String, String)>,
    pub breadcrumbs: Vec<(String, String)>,
    pub trigger: Vec<Trigger>,
    pub subscribe_to: Vec<Subscription>,
    pub rule: Vec<Rule>,
    pub validation: Vec<Validation>,
    pub menu_group: Vec<MenuGroup>,
    pub eyes_only: Option<Gate>,
    pub read_only_unless: Option<Gate>,
    /// The actions of this type that wait until the user confirms who they are.
    pub step_up: Option<StepUp>,
    /// Of a row: the totals under or over the list.
    pub summary: Option<Summary>,
    /// Of a row: the tone of the whole row.
    pub tone_when: Vec<ToneWhen>,
    pub(crate) list: OnceLock<bool>,
}

impl TypeMeta {
    /// Of a list: whether `list` shows records of its own page, by `view`.
    pub(crate) fn is_of_a_navigable_list(&self, list: &dyn Model) -> bool {
        let facets = list.facets();
        facets.crud.is_none() && facets.navigable.is_some()
    }

    pub fn new(name: &'static str, create: fn() -> Box<dyn Model>) -> Self {
        Self {
            name,
            path: name,
            create,
            fields: vec![],
            actions: vec![],
            says_its_name: false,
            route: None,
            title: None,
            page_title: None,
            subtitle: None,
            overline: None,
            title_placeholder: None,
            logo: None,
            favicon: None,
            style: None,
            css_classes: None,
            page_width: None,
            page_template: None,
            level: None,
            emits: None,
            page_size: None,
            compact: false,
            toc: false,
            static_view: false,
            auto_layout: false,
            folded_layout: false,
            confirm_on_navigation_if_dirty: false,
            no_breadcrumbs: false,
            drawer_closed: false,
            edit_in_drawer: false,
            split_crud: false,
            drag_rows: None,
            rest_listing: None,
            rest_data: None,
            read_only: false,
            plain_text: false,
            app: None,
            auto_save: None,
            form_layout: None,
            foldout_detail: None,
            record_page: None,
            welcome_banner: None,
            wizard: None,
            zones: vec![],
            breadcrumbs: vec![],
            trigger: vec![],
            subscribe_to: vec![],
            rule: vec![],
            validation: vec![],
            menu_group: vec![],
            eyes_only: None,
            read_only_unless: None,
            step_up: None,
            summary: None,
            tone_when: vec![],
            list: OnceLock::new(),
        }
    }

    /// Whether it is a `Crud` or a `List`: in a page, a list of its own and not a part of the form.
    pub fn is_list(&self) -> bool {
        *self.list.get_or_init(|| {
            let made = (self.create)();
            let facets = made.facets();
            facets.crud.is_some() || facets.listing.is_some()
        })
    }

    /// What a list opens: the types of its records and of their forms.
    pub fn records(&self) -> Vec<&'static TypeMeta> {
        let list = (self.create)();
        let facets = list.facets();
        let all =
            [facets.crud.map(|c| c.row()), facets.navigable.map(|n| n.record()), facets.editable.map(|e| e.record()), facets.creatable.map(|c| c.record())];
        all.into_iter().flatten().collect()
    }

    pub fn field(&self, id: &str) -> Option<&FieldMeta> {
        self.fields.iter().find(|f| f.id == id)
    }

    pub fn action(&self, id: &str) -> Option<&ActionMeta> {
        self.actions.iter().find(|a| a.id == id)
    }

    /// Whether both are the same type.
    pub fn is(&self, other: &TypeMeta) -> bool {
        std::ptr::eq(self, other)
    }
}

/// A field of a struct.
#[derive(Debug, Clone)]
pub struct FieldMeta {
    /// Its name on the wire: `birth_date` is `birthDate`.
    pub id: &'static str,
    pub kind: Kind,
    /// Whether its type can hold "no value".
    pub nullable: bool,
    pub label: Option<String>,
    pub help: Option<String>,
    pub placeholder: Option<String>,
    pub autocomplete: Option<String>,
    pub colspan: Option<i64>,
    pub slider_min: Option<i64>,
    pub slider_max: Option<i64>,
    pub stereotype: Option<String>,
    pub kpi: Option<String>,
    pub timestamp: Option<String>,
    /// Empty: always. Otherwise the condition, over `state`.
    pub hidden: Option<String>,
    pub disabled: Option<String>,
    pub options_layout: Option<i64>,
    pub field_style: Option<String>,
    pub div_style: Option<String>,
    pub column_width: Option<String>,
    pub frozen: Option<String>,
    pub line: Option<i64>,
    pub tooltip: Option<String>,
    pub aggregate: Option<String>,
    pub step: Option<i64>,
    pub required: bool,
    pub multiline: bool,
    pub password: bool,
    pub plain_text: bool,
    pub read_only: bool,
    pub use_radio_buttons: bool,
    pub bulleted_list: bool,
    /// A combobox whose options are suggestions: what is typed is a value too.
    pub allow_custom_value: bool,
    /// On a list: the rows it came with are all there are.
    pub not_creatable: bool,
    /// On a list: its rows have no remove.
    pub not_deletable: bool,
    pub separator_before: bool,
    pub signature: bool,
    pub photo_capture: bool,
    pub lookup: bool,
    pub searchable: bool,
    pub inline: bool,
    pub participates_in_host_save: bool,
    pub version: bool,
    pub row_status: bool,
    pub details: bool,
    pub inline_editing: bool,
    pub hidden_in_list: bool,
    pub hidden_in_view: bool,
    pub hidden_in_editor: bool,
    pub hidden_in_create: bool,
    pub generated_value: bool,
    pub editable_only_when_creating: bool,
    /// Of a list in a page: as the option of the same name of the list, only there.
    pub edit_in_drawer: bool,
    pub range_filter: bool,
    pub widget: bool,
    pub page_avatar: bool,
    pub page_header: bool,
    pub page_footer: bool,
    pub state_only: bool,
    pub money: bool,
    pub ignored: bool,
    pub section: Option<Section>,
    pub tab: Option<Tab>,
    pub min: Option<Bound>,
    pub max: Option<Bound>,
    pub length: Option<Length>,
    pub pattern: Option<Pattern>,
    pub text_field: Option<TextField>,
    pub header_badge: Option<HeaderBadge>,
    pub tree_select: Option<TreeSelect>,
    pub file_upload: Option<FileUpload>,
    pub on_row_selected: Option<RowSelected>,
    pub notice: Option<Notice>,
    pub status: Option<ValueMap>,
    pub mapped_value: Option<ValueMap>,
    pub multilingual: Option<Multilingual>,
    pub detail_form: Option<DetailForm>,
    pub rest_options: Option<RestOptions>,
    /// An icon beside it that goes to an address, which may have `${…}` of the state.
    pub link_to: Option<LinkTo>,
    pub primary_column: Option<PrimaryColumn>,
    pub priority: Option<Priority>,
    pub group_by: Option<GroupBy>,
    pub summary: Option<Summary>,
    pub main_filter: Option<MainFilter>,
    pub subresource: Option<Subresource>,
    pub panel: Option<Panel>,
    pub content_slot: Option<ContentSlot>,
    pub tone_when: Vec<ToneWhen>,
    pub icon_for: Vec<IconFor>,
    pub field_action: Vec<FieldAction>,
    pub eyes_only: Option<Gate>,
    pub read_only_unless: Option<Gate>,
    pub disabled_unless: Option<Gate>,
}

impl FieldMeta {
    pub fn new(id: &'static str, kind: Kind, nullable: bool) -> Self {
        Self {
            id,
            kind,
            nullable,
            label: None,
            help: None,
            placeholder: None,
            autocomplete: None,
            colspan: None,
            slider_min: None,
            slider_max: None,
            stereotype: None,
            kpi: None,
            timestamp: None,
            hidden: None,
            disabled: None,
            options_layout: None,
            field_style: None,
            div_style: None,
            column_width: None,
            frozen: None,
            line: None,
            tooltip: None,
            aggregate: None,
            step: None,
            required: false,
            multiline: false,
            password: false,
            plain_text: false,
            read_only: false,
            use_radio_buttons: false,
            bulleted_list: false,
            allow_custom_value: false,
            not_creatable: false,
            not_deletable: false,
            separator_before: false,
            signature: false,
            photo_capture: false,
            lookup: false,
            searchable: false,
            inline: false,
            participates_in_host_save: false,
            version: false,
            row_status: false,
            details: false,
            inline_editing: false,
            hidden_in_list: false,
            hidden_in_view: false,
            hidden_in_editor: false,
            hidden_in_create: false,
            generated_value: false,
            editable_only_when_creating: false,
            edit_in_drawer: false,
            range_filter: false,
            widget: false,
            page_avatar: false,
            page_header: false,
            page_footer: false,
            state_only: false,
            money: false,
            ignored: false,
            section: None,
            tab: None,
            min: None,
            max: None,
            length: None,
            pattern: None,
            text_field: None,
            header_badge: None,
            tree_select: None,
            file_upload: None,
            on_row_selected: None,
            notice: None,
            status: None,
            mapped_value: None,
            multilingual: None,
            detail_form: None,
            rest_options: None,
            link_to: None,
            primary_column: None,
            priority: None,
            group_by: None,
            summary: None,
            main_filter: None,
            subresource: None,
            panel: None,
            content_slot: None,
            tone_when: vec![],
            icon_for: vec![],
            field_action: vec![],
            eyes_only: None,
            read_only_unless: None,
            disabled_unless: None,
        }
    }

    /// The type of a nested form.
    pub fn nested(&self) -> Option<&'static TypeMeta> {
        match self.kind {
            Kind::Model(describe) => Some(describe()).filter(|t| !t.is_list()),
            _ => None,
        }
    }

    /// The type of a list the page embeds: it has its own state, and nothing of it is the page's.
    pub fn embedded_list(&self) -> Option<&'static TypeMeta> {
        match self.kind {
            Kind::Model(describe) => Some(describe()).filter(|t| t.is_list()),
            _ => None,
        }
    }

    /// Drawn, with no value in the page's state.
    pub fn has_no_value(&self) -> bool {
        matches!(self.kind, Kind::Component) || self.embedded_list().is_some() || self.is_a_grid_of_structs()
    }

    /// No screen draws a list of lists of structs, so nothing of it goes to the browser and nothing comes back.
    fn is_a_grid_of_structs(&self) -> bool {
        let mut of = &self.kind;
        let mut depth = 0;
        while let Kind::List(inner) = of {
            (of, depth) = (inner, depth + 1);
        }
        depth > 1 && matches!(of, Kind::Model(_))
    }

    /// Whether it is a list the page embeds that takes something from the page's field `name`.
    pub fn is_about(&self, name: &str) -> bool {
        let Some(list) = self.embedded_list() else { return false };
        let declared = self.subresource.iter().flat_map(|s| &s.context).filter_map(|c| c.split_once('='));
        list.field(name).is_some() || declared.into_iter().any(|(_, from)| from.trim() == name)
    }

    /// The type of the rows of a list of structs.
    pub fn row(&self) -> Option<&'static TypeMeta> {
        match &self.kind {
            Kind::List(of) => match **of {
                Kind::Model(describe) => Some(describe()),
                _ => None,
            },
            _ => None,
        }
    }

    pub fn always_hidden(&self) -> bool {
        self.hidden.as_deref() == Some("")
    }

    /// The condition that hides it, when it is one.
    pub fn hidden_when(&self) -> Option<&str> {
        self.hidden.as_deref().filter(|e| !e.is_empty())
    }
}

/// A method the page offers or shows.
#[derive(Debug, Clone, Default)]
pub struct ActionMeta {
    pub id: &'static str,
    pub label: Option<String>,
    pub shortcut: Option<String>,
    pub kpi: Option<String>,
    pub button: Option<Button>,
    pub toolbar: Option<Toolbar>,
    pub action: Option<ActionOptions>,
    /// `#[handler]`: what a trigger, a field action or a selection names; the page does not list it.
    pub handler: bool,
    pub fab: Option<Fab>,
    pub list_toolbar_button: Option<ListToolbarButton>,
    /// The label of a button that each group of the list has. The group is in the parameters, as `_groupValue`.
    pub group_action: Option<String>,
    pub view_toolbar_button: Option<ViewToolbarButton>,
    pub wizard_completion: Option<WizardCompletion>,
    pub menu_item: Option<MenuItem>,
    pub app_context: Option<AppContext>,
    pub banner: Option<Banner>,
    /// Its button makes this call, and the method is not run.
    pub rest_action: Option<RestAction>,
    pub eyes_only: Option<Gate>,
    pub disabled_unless: Option<Gate>,
    /// It waits until the user confirms who they are.
    pub step_up: Option<StepUp>,
    /// What an `#[app_context]` method answers.
    pub returns: Option<Kind>,
}

impl ActionMeta {
    pub fn new(id: &'static str) -> Self {
        Self { id, ..Self::default() }
    }

    /// Whether something of a screen runs it.
    pub(crate) fn is_offered(&self) -> bool {
        let of_a_page = self.handler || self.action.is_some() || self.button.is_some() || self.toolbar.is_some() || self.fab.is_some();
        let of_a_list = self.list_toolbar_button.is_some() || self.group_action.is_some() || self.view_toolbar_button.is_some();
        of_a_page || of_a_list || self.wizard_completion.is_some()
    }

    pub fn shortcut(&self) -> Option<&str> {
        self.shortcut.as_deref().or_else(|| self.action.as_ref()?.shortcut.as_deref())
    }

    /// The list whose bulk bar shows this button.
    pub fn for_grid(&self) -> Option<&str> {
        self.button.as_ref()?.for_grid.as_deref().map(str::trim).filter(|g| !g.is_empty())
    }
}

macro_rules! options {
    ($($(#[$doc:meta])* $name:ident { $($(#[$member_doc:meta])* $member:ident: $ty:ty,)* })*) => {$(
        $(#[$doc])*
        #[derive(Debug, Clone, Default)]
        pub struct $name { $($(#[$member_doc])* pub $member: $ty,)* }
    )*};
}

options! {
    /// Who may: at least one of the names of EACH list that has any.
    Gate { roles: Vec<String>, groups: Vec<String>, scopes: Vec<String>, permissions: Vec<String>, }
    App {
        title: Option<String>, subtitle: Option<String>, variant: Option<String>, layout: Option<String>, accent_color: Option<String>,
        page_width: Option<String>, density: Option<String>, density_toggle: bool, ask_label: Option<String>, ask_icon: Option<String>,
        back_link: Option<String>, theme_toggle: bool, default_color_scheme: Option<String>, command_center: bool, chromeless: bool,
        access_keys: bool, web_mcp: bool, live_updates: bool, presence: bool, mobile_qr: bool, idle_timeout_minutes: Option<f64>,
        idle_warning_seconds: Option<i64>, idle_sign_out_url: Option<String>, inbox: bool, os_notifications: bool,
    }
    /// The user confirms who they are before it runs. `actions` is of a type: the ones of it that wait. `method` is the name
    /// of a `StepUpProvider`; the first one if it is not said. A proof lasts 300 seconds if it is not said.
    StepUp { actions: Vec<String>, max_age_seconds: Option<i64>, method: Option<String>, }
    AutoSave { action: Option<String>, debounce_millis: Option<i64>, }
    FormLayout { columns: Option<i64>, labels_aside: Option<String>, }
    FoldoutDetail { overview: Vec<String>, folded: Vec<String>, orientation: Option<String>, }
    RecordPage { edit_in_place: bool, }
    WelcomeBanner { title: Option<String>, subtitle: Option<String>, image: Option<String>, tone: Option<String>, overline: Option<String>, }
    WizardLook { layout: Option<String>, progress: Option<String>, back: Option<String>, next: Option<String>, }
    Trigger {
        on: String, action: String, called_action: Option<String>, property_name: Option<String>, event_name: Option<String>,
        condition: Option<String>, timeout_millis: Option<i64>, times: Option<i64>, background: Option<bool>,
    }
    Subscription { event: String, action: String, source: Option<String>, from: Option<String>, condition: Option<String>, }
    /// A client rule: when `filter` holds over `state`, `action` happens.
    Rule {
        filter: String, action: String, field_name: Option<String>, field_attribute: Option<String>, value: Option<Value>,
        expression: Option<String>, result: Option<String>, action_id: Option<String>,
    }
    Validation { condition: String, field_id: Option<String>, message: String, }
    MenuGroup { path: String, display: Option<String>, }

    Section {
        caption: String, zone: String, property_list: bool, frameless: bool, edit_action: Option<String>, add_action: Option<String>,
        view_more_action: Option<String>, sticky: bool, columns: i64, style: String, dense: bool, panel_width: Option<String>,
    }
    Tab { name: String, open: bool, key: Option<String>, show: Option<String>, shortcut: Option<String>, load: Option<String>, }
    Bound { value: f64, message: Option<String>, }
    Length { min: Option<i64>, max: Option<i64>, message: Option<String>, }
    Pattern { regexp: String, message: Option<String>, }
    TextField { container: Option<String>, size: Option<String>, no_margins: bool, }
    HeaderBadge { label: Option<String>, color: Option<String>, }
    TreeSelect { leaves_only: bool, }
    FileUpload { accept: Option<String>, max_bytes: Option<i64>, multiple: bool, storage: Option<String>, }
    RowSelected { method: String, shortcut: Option<String>, }
    Notice { theme: Option<String>, icon: Option<String>, slim: bool, full_width: bool, action_label: Option<String>, action_id: Option<String>, }
    ValueMap { mappings: Vec<(String, String)>, default: Option<String>, }
    Multilingual { languages: Vec<String>, multiline: bool, auto_translate: bool, translatable: Option<bool>, }
    DetailForm { position: Option<String>, columns: i64, style: Option<String>, theme: Option<String>, min_height_when_detail_visible: Option<String>, }
    RestOptions {
        source: Option<String>, url: Option<String>, method: Option<String>, items_path: Option<String>, value_path: Option<String>,
        label_path: Option<String>, headers: Vec<(String, String)>, body: Option<String>, proxy: bool,
    }
    RestListing {
        source: Option<String>, url: Option<String>, method: Option<String>, headers: Vec<(String, String)>, body: Option<String>, proxy: bool,
        items_path: Option<String>, row_route: Option<String>,
    }
    RestData {
        source: Option<String>, url: Option<String>, method: Option<String>, headers: Vec<(String, String)>, body: Option<String>, proxy: bool,
        result_path: Option<String>,
    }
    RestAction {
        source: Option<String>, url: Option<String>, method: Option<String>, headers: Vec<(String, String)>, body: Option<String>, proxy: bool,
        success_message: Option<String>, result_path: Option<String>, success_route: Option<String>, for_each_selected_row: bool,
    }
    LinkTo { href: String, icon: String, title: String, target: String, }
    PrimaryColumn { caption: Option<String>, leading: Option<String>, }
    Priority { value: i64, identifier: bool, }
    GroupBy { display: Option<String>, columns: Vec<String>, }
    Summary { by: Option<String>, position: Option<String>, }
    MainFilter { folds_to_chip: bool, }
    Subresource {
        tab: Option<String>, order: i64, help: Option<String>, load: Option<String>, show: Option<String>, show_title: Option<bool>, context: Vec<String>,
    }
    Panel { title: Option<String>, subtitle: Option<String>, col_span: Option<i64>, row_span: Option<i64>, icon: Option<String>, open: Option<bool>, }
    ContentSlot { key: String, fallback: Option<String>, timeout_ms: Option<i64>, description: Option<String>, degrade_to_client: bool, }
    ToneWhen { expression: String, tone: String, }
    IconFor { value: String, icon: String, tone: Option<String>, label: Option<String>, }
    FieldAction { method: String, label: Option<String>, icon: Option<String>, }

    ActionOptions {
        timeout_millis: Option<i64>, idempotent: bool, confirmation_required: bool, confirmation_title: Option<String>,
        confirmation_message: Option<String>, confirmation_text: Option<String>, confirmation_denial_text: Option<String>, background: bool,
        sse: bool, href: Option<String>, js: Option<String>, custom_event: Option<String>, custom_event_detail: Option<String>,
        shortcut: Option<String>, offline: Option<String>, busy_label: Option<String>,
        modal_title: Option<String>,
    }
    Button {
        label: Option<String>, group: Option<String>, order: i64, for_grid: Option<String>, section: Option<String>, enabled_when: Option<String>,
        visible_when: Option<String>, disabled_reason: Option<String>, confirm: Option<String>, selection: Option<String>,
    }
    Toolbar {
        label: Option<String>, button_style: Option<String>, color: Option<String>, size: Option<String>, group: Option<String>,
        group_primary: bool, separator_before: bool, order: i64, section: Option<String>, enabled_when: Option<String>,
        visible_when: Option<String>, disabled_reason: Option<String>, confirm: Option<String>, selection: Option<String>,
    }
    ListToolbarButton {
        label: Option<String>, confirmation_required: bool, rows_selected_required: Option<bool>, section: Option<String>,
        enabled_when: Option<String>, visible_when: Option<String>, disabled_reason: Option<String>, confirm: Option<String>, selection: Option<String>,
    }
    ViewToolbarButton { label: Option<String>, confirmation_required: bool, }
    WizardCompletion { label: Option<String>, available_from_step: Option<i64>, }
    Fab { icon: String, label: Option<String>, order: i64, button_style: Option<String>, }
    Banner { theme: Option<String>, title: String, closeable: bool, timeout_seconds: Option<i64>, }
    MenuItem {
        label: Option<String>, view: Option<Describe>, route: Option<String>, group: Option<String>, description: Option<String>,
        icon: Option<String>, image: Option<String>,
        /// The address of another Mateu application, whose menu goes here. The ones below are only of it.
        remote: Option<String>, path: Option<String>, consumed_route: Option<String>, server_side_type: Option<String>, explode: bool, hidden: bool,
    }
    AppContext {
        label: Option<String>,
        /// The option taken while the user has picked none: a choice's value. None: the selector starts empty.
        default_value: Option<String>,
    }
}
