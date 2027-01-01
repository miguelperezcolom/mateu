//! What a screen can decide while it runs. Every method has an answer already: write the ones you need.

use crate::component::Component;
use crate::context::RequestContext;
use crate::effect::{PageBanner, UiCommand};
use crate::meta::LinkTo;
use crate::rest::DeclaredCall;
use crate::wire;
use serde_json::Value;

/// `impl Page for Invoice { fn title(&self) -> Option<String> { … } }`
///
/// Where a method answers an `Option`, `None` leaves what the attributes say.
pub trait Page: Send + Sync {
    /// Loads what the page starts with. It runs on **every** request, as Java's `Hydratable`: a load and each action,
    /// after the fields have what the browser holds. Write what the user may change only when `request.is_load()`.
    fn opened(&mut self, _request: &RequestContext) {}

    fn title(&self) -> Option<String> {
        None
    }
    fn page_title(&self) -> Option<String> {
        None
    }
    fn subtitle(&self) -> Option<String> {
        None
    }
    fn overline(&self) -> Option<String> {
        None
    }
    fn title_placeholder(&self) -> Option<String> {
        None
    }
    fn page_width(&self) -> Option<String> {
        None
    }
    fn banners(&self) -> Option<Vec<PageBanner>> {
        None
    }
    fn header_badges(&self) -> Option<Vec<Component>> {
        None
    }
    fn toolbar(&self) -> Option<Vec<Component>> {
        None
    }
    fn buttons(&self) -> Option<Vec<Component>> {
        None
    }
    fn commands(&self) -> Vec<UiCommand> {
        vec![]
    }
    fn breadcrumbs(&self) -> Option<Vec<(String, String)>> {
        None
    }
    fn avatar(&self) -> Option<Component> {
        None
    }
    fn header(&self) -> Option<Vec<Component>> {
        None
    }
    fn footer(&self) -> Option<Vec<Component>> {
        None
    }
    fn peers(&self) -> Option<wire::PeerNavDto> {
        None
    }
    /// The tone of a tab (by its key or its label) or of a key figure (by its field).
    fn tone_of(&self, _name: &str) -> Option<String> {
        None
    }

    /// The whole content of the page, drawn by hand instead of from its fields.
    fn component(&self) -> Option<Component> {
        None
    }
    /// The style of a page drawn by hand.
    fn component_style(&self) -> Option<String> {
        Some("max-width:900px;margin: auto;".into())
    }

    fn label_of(&self, _field: &str) -> Option<String> {
        None
    }
    fn description_of(&self, _field: &str) -> Option<String> {
        None
    }
    fn style_of(&self, _field: &str) -> Option<String> {
        None
    }
    fn stereotype_of(&self, _field: &str) -> Option<String> {
        None
    }
    fn colspan_of(&self, _field: &str) -> Option<i64> {
        None
    }
    fn is_required(&self, _field: &str) -> bool {
        false
    }
    fn is_read_only(&self, _field: &str) -> bool {
        false
    }
    /// Of a field or an action.
    fn is_disabled(&self, _member: &str) -> bool {
        false
    }
    /// Of a field or an action.
    fn is_hidden(&self, _member: &str) -> bool {
        false
    }

    /// The link beside a field, instead of the one it declares.
    fn link_of(&self, _field: &str) -> Option<LinkTo> {
        None
    }
    /// Of a list: whether a `#[group_action]` is not for this group. Its button is not drawn, and nobody can run it.
    fn hides_on_group(&self, _action: &str, _group: &str) -> bool {
        false
    }

    /// The values a field offers.
    fn options(&self, _field: &str) -> Vec<wire::OptionDto> {
        vec![]
    }
    /// The text of the value a lookup holds.
    fn lookup_label(&self, _field: &str, _value: &Value) -> Option<String> {
        None
    }
    /// The page of a lookup's options that match `text`.
    fn lookup(&self, field: &str, _text: &str, _page: usize, _size: usize) -> LookupPage {
        let options = self.options(field);
        LookupPage { total: options.len(), options }
    }

    /// The calls of the parts written in code that the server makes (`proxied`): it makes no other. Say them from what
    /// the server has, never from the fields.
    fn rest_calls(&self) -> Vec<DeclaredCall> {
        vec![]
    }

    /// Client rules besides the declared ones.
    fn rules(&self) -> Vec<wire::RuleDto> {
        vec![]
    }
    /// Client validations INSTEAD of the ones the fields declare: the server then checks none for you.
    fn validations(&self) -> Option<Vec<wire::ValidationDto>> {
        None
    }
}

#[derive(Debug, Clone, Default)]
pub struct LookupPage {
    pub options: Vec<wire::OptionDto>,
    pub total: usize,
}

/// What an app shell can decide while it runs. It goes with `#[ui("/", app("Title"))]`.
pub trait AppPage: Send + Sync {
    /// The whole shell in code.
    fn shell(&self) -> Option<AppShell> {
        None
    }
    fn menu(&self) -> Option<Vec<MenuEntry>> {
        None
    }
    fn header_actions(&self) -> Vec<wire::AppHeaderActionDto> {
        vec![]
    }
    fn widgets(&self) -> Option<Vec<Component>> {
        None
    }
    /// The options of a selector declared with `#[app_context]` whose method answers no enum.
    fn context_options(&self, _selector: &str) -> Vec<wire::OptionDto> {
        vec![]
    }
    /// A bell with the messages kept in the inbox, as `app(…, inbox = true)`. With
    /// [`Notifications`](crate::inbox::Notifications) there is one anyway.
    fn has_notifications(&self) -> bool {
        false
    }
    /// The command palette asks [`GlobalSearch`](crate::inbox::GlobalSearch), which turns it on by itself.
    fn has_global_search(&self) -> bool {
        false
    }
    /// The user is still there.
    fn keep_alive(&self) {}
}

#[derive(Debug, Clone, Default)]
pub struct MenuEntry {
    pub label: String,
    pub route: String,
    /// `cards`: its children are shown as cards.
    pub display: Option<String>,
    pub description: Option<String>,
    pub icon: Option<String>,
    pub image: Option<String>,
    pub submenus: Vec<MenuEntry>,
    /// Its place is for the menu of another application.
    pub remote: Option<RemoteMenu>,
}

/// A section that is another Mateu application: the browser asks it for its menu, and puts it where the entry is.
#[derive(Debug, Clone, Default)]
pub struct RemoteMenu {
    pub base_url: String,
    /// Its screens are under this one here.
    pub path: Option<String>,
    pub route: String,
    pub consumed_route: String,
    pub server_side_type: String,
    /// Its entries are of this menu, and not under one of their own.
    pub explode: bool,
    /// Not in the menu; its addresses work.
    pub hidden: bool,
}

impl RemoteMenu {
    pub fn new(base_url: impl Into<String>, path: impl Into<String>) -> Self {
        Self { base_url: base_url.into(), path: Some(path.into()), ..Self::default() }
    }

    /// As it is written in YAML; `None` when nobody could find it.
    pub(crate) fn node(&self, label: &str) -> Option<Value> {
        let path = self.path.as_deref().filter(|p| !p.trim().is_empty());
        let named = !self.base_url.trim().is_empty() && (path.is_some() || !label.trim().is_empty());
        named.then(|| {
            serde_json::json!({
                "type": "RemoteMenu", "baseUrl": self.base_url, "path": path, "label": label, "route": self.route, "hidden": self.hidden,
                "consumedRoute": self.consumed_route, "serverSideType": self.server_side_type, "explode": self.explode,
            })
        })
    }
}

impl MenuEntry {
    pub fn new(label: impl Into<String>, route: impl Into<String>) -> Self {
        Self { label: label.into(), route: route.into(), ..Self::default() }
    }
    /// With the name its path has; `label` gives it another.
    pub fn remote(remote: RemoteMenu) -> Self {
        Self { remote: Some(remote), ..Self::default() }
    }
    pub fn label(mut self, label: impl Into<String>) -> Self {
        self.label = label.into();
        self
    }
    pub fn submenus(mut self, submenus: impl IntoIterator<Item = MenuEntry>) -> Self {
        self.submenus = submenus.into_iter().collect();
        self
    }
    pub fn description(mut self, text: impl Into<String>) -> Self {
        self.description = Some(text.into());
        self
    }
    pub fn icon(mut self, icon: impl Into<String>) -> Self {
        self.icon = Some(icon.into());
        self
    }
    pub fn cards(mut self) -> Self {
        self.display = Some("cards".into());
        self
    }
}

/// `wire` holds every member of the wire's `App` that is sent as it is; the ones here need work.
#[derive(Debug, Clone, Default)]
pub struct AppShell {
    pub menu: Vec<MenuEntry>,
    pub widgets: Vec<Component>,
    pub back_link_to_parent: bool,
    pub idle_timeout_minutes: Option<f64>,
    pub idle_warning_seconds: Option<i64>,
    pub idle_sign_out_url: Option<String>,
    pub wire: wire::AppDto,
}
