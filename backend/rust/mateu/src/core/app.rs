//! The shell around the pages: its menu, its header and where it starts.

use super::access;
use super::build::{Node, metadata, obj, on, said};
use super::drawing::Drawing;
use super::fields::choices;
use super::increment::Increment;
use super::naming::{humanize, humanize_constant};
use super::registry::{Registry, normalize_route};
use super::request::{Answer, Exchange, Rq};
use crate::component::Json;
use crate::hooks::{AppPage, AppShell, MenuEntry, RemoteMenu};
use crate::meta::{App, TypeMeta};
use serde_json::{Value, json};

const KEEP_ALIVE: &str = "_keep-alive";

/// A route that names no page: the app is not drawn inside itself.
fn is_terminal(route: &str) -> bool {
    let route = route.trim_end_matches('/');
    route.ends_with("_no_home_route") || route.ends_with("_page")
}

pub(crate) fn joined(head: &str, tail: &str) -> String {
    format!("{}/{}", head.trim_end_matches('/'), tail.trim_start_matches('/'))
}

pub(crate) fn below<'r>(mount: &str, route: &'r str) -> &'r str {
    match route.strip_prefix(mount) {
        Some("") if !mount.is_empty() => "/",
        Some(rest) if rest.starts_with('/') => rest,
        _ => route,
    }
}

fn submenus(item: &Value) -> &[Value] {
    item["submenus"].as_array().map_or(&[], Vec::as_slice)
}

pub(crate) fn count(items: &[Value]) -> usize {
    items.iter().map(|i| 1 + count(submenus(i))).sum()
}

fn first_route(items: &[Value]) -> Option<&str> {
    items.iter().find_map(|item| {
        if submenus(item).is_empty() { item["route"].as_str().filter(|r| !r.is_empty() && item["remote"] != true) } else { first_route(submenus(item)) }
    })
}

pub(crate) fn variant(declared: Option<&str>, items: &[Value]) -> String {
    if let Some(declared) = declared.filter(|v| *v != "AUTO") {
        return declared.into();
    }
    let deep = |i: &Value| !submenus(i).is_empty();
    fn has_remote(items: &[Value]) -> bool {
        items.iter().any(|i| i["remote"] == true || has_remote(submenus(i)))
    }
    if has_remote(items) {
        "MENU_ON_TOP"
    } else if !items.iter().any(deep) {
        "TABS"
    } else if items.iter().any(|i| submenus(i).iter().any(deep)) {
        "TILES"
    } else if items.len() > 7 {
        "HAMBURGER_MENU"
    } else {
        "MENU_ON_TOP"
    }
    .into()
}

pub(crate) fn page_width(name: Option<&str>) -> Option<&str> {
    match name?.trim() {
        "FIXED" | "fixed" => Some("fixed"),
        "FULL_WIDTH" | "fullWidth" => Some("fullWidth"),
        "EDGE_TO_EDGE" | "edgeToEdge" => Some("edgeToEdge"),
        _ => None,
    }
}

pub(crate) fn one_of(value: Option<&str>, names: &[&str]) -> Option<String> {
    value.map(|v| v.trim().to_lowercase()).filter(|v| names.contains(&v.as_str()))
}

pub(crate) fn idle_session(minutes: Option<f64>, warning: Option<i64>, sign_out: Option<&str>, mount: &str) -> Option<Value> {
    let timeout = minutes.filter(|m| *m > 0.0 && m.is_finite())? * 60.0;
    let warning = warning.filter(|w| *w != 0).unwrap_or(60) as f64;
    let sign_out = said(sign_out).unwrap_or(if mount.is_empty() { "/" } else { mount });
    let number = crate::model::plain_number;
    Some(json!({
        "timeoutSeconds": number(timeout), "warningSeconds": number(warning.min(timeout).max(5.0)), "signOutUrl": sign_out,
        "keepAliveActionId": KEEP_ALIVE,
    }))
}

impl Registry {
    /// The nearest page above a route, and its name.
    pub(crate) fn above(&self, route: &str) -> Option<(String, String)> {
        let mut path = route.trim_end_matches('/');
        while let Some((head, _)) = path.rsplit_once('/').filter(|(head, _)| !head.is_empty()) {
            path = head;
            if let Some(page) = self.resolve(None, path) {
                let segment = path.rsplit('/').next().unwrap_or_default();
                return Some((path.into(), said(page.title.as_deref()).map_or_else(|| humanize_constant(segment), String::from)));
            }
        }
        None
    }
}

impl Exchange<'_> {
    /// A load that names the app at the route of one of its pages is for the page.
    pub fn of_the_page(&self) -> Option<Rq> {
        let registry = self.mateu.registry();
        let app = registry.by_name(self.rq.server_side_type.as_deref()?).filter(|p| p.app.is_some() && self.rq.is_load())?;
        let (owner, _) = registry.resolve_by_prefix(&self.rq.route).filter(|(o, _)| !o.is(app))?;
        // The shell and its access come first, whatever page is inside.
        access::may_open(self.who(), app).then(|| Rq { server_side_type: Some(owner.name.into()), ..self.rq.clone() })
    }

    /// What the shell answers: itself, with the page it starts with.
    pub fn app(&self) -> Answer {
        let (rq, registry) = (self.rq, self.mateu.registry());
        let (who, wanted) = (self.who(), rq.server_side_type.as_deref());
        let named = [wanted.and_then(|t| registry.by_name(t)), registry.resolve(None, &rq.route)];
        for app in named.into_iter().flatten().filter(|p| p.app.is_some()) {
            access::ensure_may_open(who, app)?;
        }
        if rq.action_id == KEEP_ALIVE {
            if let Some(app) = wanted.and_then(|t| registry.by_name(t)).or(registry.app()) {
                access::ensure_may_open(who, app)?;
                if let Some(app) = (app.create)().facets().app {
                    app.keep_alive();
                }
            }
            return Ok(Some(Increment::default()));
        }
        if !rq.is_load() {
            return Ok(None);
        }
        let owner = registry.resolve_by_prefix(&rq.route).map(|(page, _)| page);
        let is = |page: Option<&TypeMeta>, app: &TypeMeta| page.is_some_and(|p| p.is(app));
        if wanted.is_none()
            && rq.consumed_route.as_deref() == Some("_empty")
            && let Some(app) = registry.app()
            && !rq.path().is_empty()
            && owner.is_some()
            && !is(registry.resolve(None, &rq.route), app)
        {
            access::ensure_may_open(who, app)?;
            return Ok(Some(self.shell(app, Some(&rq.route))));
        }
        let Some(app) = registry.resolve(wanted, &rq.route).filter(|p| p.app.is_some()) else { return Ok(None) };
        Ok((!is_terminal(&rq.route)).then(|| self.shell(app, None)))
    }

    fn shell(&self, page: &'static TypeMeta, home: Option<&str>) -> Increment {
        let mount = match normalize_route(page.route.as_deref().unwrap_or_default()) {
            "" => String::new(),
            route => format!("/{route}"),
        };
        self.shell_at(page, home, &mount, None, &Json::new())
    }

    /// The app of `page` at `mount`, with a menu that is not its own when there is one.
    pub fn shell_at(&self, page: &'static TypeMeta, home: Option<&str>, mount: &str, menu: Option<Vec<Value>>, about: &Json) -> Increment {
        let drawing = self.drawing();
        let mut model = (page.create)();
        for (name, value) in about {
            if let Some(field) = model.field_mut(name) {
                field.assign(value);
            }
        }
        let facets = model.facets();
        let shell = facets.app.and_then(AppPage::shell);
        let (component, title) = drawing.app(page, &*model, facets.app, shell.as_ref(), home, mount, menu);
        let mut out = Increment::fragment(json!({"targetComponentId": self.rq.initiator, "component": component, "action": "Replace"}));
        if shell.is_none() {
            out.commands.push(json!({"targetComponentId": self.rq.initiator, "type": "SetWindowTitle", "data": title}));
        }
        out
    }
}

/// Whether an application has a stream, and says who else is on a record.
fn follows(code: &Value, options: &App) -> (bool, bool) {
    let flag = |name: &str, declared: bool| code[name].as_bool().unwrap_or(declared);
    (flag("liveUpdates", options.live_updates), flag("presence", options.presence))
}

pub(crate) fn live_of(page: &TypeMeta, model: &dyn crate::Model) -> (bool, bool) {
    let shell = model.facets().app.and_then(AppPage::shell);
    let code = shell.and_then(|s| serde_json::to_value(&s.wire).ok()).unwrap_or_default();
    follows(&code, page.app.as_ref().unwrap_or(&App::default()))
}

impl Drawing<'_> {
    /// Whether the views the caller saves are kept on the server.
    pub fn keeps_views(&self) -> bool {
        self.mateu.saved_views().is_some() && self.request.identity.as_ref().is_some_and(|who| !who.name.trim().is_empty())
    }

    /// The values of the header; in an application with a stream, with what was said last of each.
    pub fn header_values(&self, mut declared: Vec<Value>, live: bool) -> Vec<Value> {
        let said = if live { self.mateu.live().header_values() } else { Default::default() };
        for value in &mut declared {
            if let Some(now) = value["id"].as_str().and_then(|id| said.get(id)) {
                value["value"] = now.as_str().into();
            }
        }
        declared
    }

    #[allow(clippy::too_many_arguments)]
    fn app(
        &self,
        page: &'static TypeMeta,
        model: &dyn crate::Model,
        own: Option<&dyn AppPage>,
        shell: Option<&AppShell>,
        home: Option<&str>,
        mount: &str,
        menu: Option<Vec<Value>>,
    ) -> (Value, String) {
        let default = App::default();
        let options = page.app.as_ref().unwrap_or(&default);
        let registry = self.mateu.registry();
        let mut items = match (shell, own.and_then(AppPage::menu)) {
            (Some(shell), _) => shell.menu.iter().filter_map(|e| self.menu_entry(e)).collect(),
            (None, Some(menu)) => menu.iter().filter_map(|e| self.menu_entry(e)).collect(),
            (None, None) => self.declared_menu(page),
        };
        if let Some(menu) = menu {
            items = menu;
        }
        self.mounted(&mut items, mount, page.name, "");
        let text = |v: &Value, name: &str| said(v[name].as_str()).map(String::from);
        let code = shell.and_then(|s| serde_json::to_value(&s.wire).ok()).unwrap_or(json!({}));
        let title = self.t(&text(&code, "title").or(options.title.clone()).unwrap_or_else(|| humanize(page.name)));
        let home_route =
            home.map(String::from).or(text(&code, "homeRoute")).or_else(|| first_route(&items).map(String::from)).unwrap_or("_no_home_route".into());
        let flag = |v: &Value, name: &str, declared: bool| on(v[name].as_bool().unwrap_or(declared));
        let (live, presence) = follows(&code, options);
        let chromeless = flag(&code, "chromeless", options.chromeless);
        let command_center = on(chromeless.is_some() || flag(&code, "commandCenterEnabled", options.command_center).is_some());
        let to_parent = shell.is_some_and(|s| s.back_link_to_parent) || options.back_link.as_deref().is_some_and(|b| b.eq_ignore_ascii_case("PARENT"));
        let parent = registry.above(mount).filter(|_| to_parent);
        let selectors = self.selectors(page, own, &code);
        let mut actions: Vec<Value> = array(&code, "contextActions").iter().map(|a| self.header_action(a, mount)).collect();
        actions.extend(own.map(AppPage::header_actions).unwrap_or_default().iter().map(|a| obj(serde_json::to_value(a).unwrap_or_default()).into()));
        let facets = model.facets();
        let has_inbox = options.inbox || facets.notifications.is_some() || own.is_some_and(AppPage::has_notifications);
        let (notifications, search) = (on(has_inbox), on(facets.global_search.is_some()));
        let mut capabilities = vec![];
        for (name, needed) in [
            ("command-center", command_center.is_some()),
            ("context-selectors", !selectors.is_empty()),
            ("global-search", search.is_some()),
            ("header-actions", !actions.is_empty()),
            ("notifications", notifications.is_some()),
            ("sse", text(&code, "sseUrl").is_some()),
        ] {
            if needed {
                capabilities.push(name);
            }
        }
        let home_type = registry.resolve(None, &home_route).filter(|p| !p.is(page) && !is_terminal(&home_route)).map_or(page.name, |p| p.name);
        let idle = shell
            .and_then(|s| idle_session(s.idle_timeout_minutes, s.idle_warning_seconds, s.idle_sign_out_url.as_deref(), mount))
            .or_else(|| idle_session(options.idle_timeout_minutes, options.idle_warning_seconds, options.idle_sign_out_url.as_deref(), mount));
        let (told_on_phones, told_when_closed) = self.mateu.notifies_phones(code["osNotifications"].as_bool().unwrap_or(options.os_notifications));
        let props = json!({
            "title": title,
            "subtitle": self.opt_t(text(&code, "subtitle").or(options.subtitle.clone()).as_deref()),
            "variant": text(&code, "variant").unwrap_or_else(|| variant(options.variant.as_deref(), &items)),
            "route": shell.is_none().then_some(mount),
            "rootRoute": mount,
            "fabs": self.fabs(page),
            "totalMenuOptions": count(&items),
            "menu": items,
            "homeRoute": home_route,
            "homeConsumedRoute": text(&code, "homeConsumedRoute").unwrap_or(mount.into()),
            "homeBaseUrl": text(&code, "homeBaseUrl").unwrap_or_default(),
            "homeUriPrefix": text(&code, "homeUriPrefix"),
            "homeServerSideType": text(&code, "homeServerSideType").unwrap_or(home_type.into()),
            "serverSideType": page.name,
            "contextSelectors": selectors,
            "contextActions": actions,
            "osNotifications": told_on_phones,
            "pushNotifications": told_when_closed,
            "notificationsEnabled": notifications,
            "globalSearchEnabled": search,
            "commandCenterEnabled": command_center,
            "chromeless": chromeless,
            "accessKeys": flag(&code, "accessKeys", options.access_keys),
            "webMcp": on(options.web_mcp),
            "themeToggle": flag(&code, "themeToggle", options.theme_toggle),
            "mobileQr": flag(&code, "mobileQr", options.mobile_qr),
            "liveUpdates": on(live),
            "presence": on(presence),
            "savedViewsOnServer": on(self.keeps_views()),
            "restSources": self.mateu.definitions().specs.sources.wire(None),
            "defaultColorScheme": one_of(code["defaultColorScheme"].as_str().or(options.default_color_scheme.as_deref()), &["light", "dark"]),
            "layout": text(&code, "layout").or(options.layout.clone()).unwrap_or("SINGLE_SLOT".into()),
            "accentColor": text(&code, "accentColor").or(options.accent_color.clone()),
            "pageWidth": page_width(code["pageWidth"].as_str()).or(page_width(options.page_width.as_deref())),
            "density": one_of(code["density"].as_str().or(options.density.as_deref()), &["compact", "dense"]),
            "densityToggle": flag(&code, "densityToggle", options.density_toggle),
            "askLabel": options.ask_label,
            "askIcon": options.ask_icon,
            "logo": text(&code, "logo").or(page.logo.clone()),
            "favicon": text(&code, "favicon").or(page.favicon.clone()),
            "drawerClosed": flag(&code, "drawerClosed", page.drawer_closed),
            "style": text(&code, "style").or(page.style.clone()),
            "cssClasses": text(&code, "cssClasses").or(page.css_classes.clone()),
            "noBreadcrumbs": on(page.no_breadcrumbs || to_parent),
            "backRoute": parent.as_ref().map(|(route, _)| route),
            "backLabel": parent.as_ref().map(|(_, label)| label),
            "locale": self.request.locale,
            "requiredCapabilities": capabilities,
            "idleSession": idle,
            "sseUrl": text(&code, "sseUrl"),
            "mcpUrl": text(&code, "mcpUrl"),
            "uploadUrl": text(&code, "uploadUrl"),
            "followLabel": text(&code, "followLabel"),
            "followingLabel": text(&code, "followingLabel"),
            "shortcuts": array(&code, "shortcuts").iter().filter_map(|s| shortcut(s, mount)).collect::<Vec<_>>(),
            "headerValues": self.header_values(array(&code, "headerValues").to_vec(), live),
        });
        let mut widgets: Vec<Value> = shell.map(|s| &s.widgets[..]).unwrap_or_default().iter().map(|w| self.map_component(w)).collect();
        match own.and_then(AppPage::widgets) {
            Some(own) => widgets.extend(own.iter().map(|w| self.map_component(w))),
            None => {
                let fields = page.fields.iter().filter(|f| f.widget && access::may_read(self.who(), f));
                widgets.extend(fields.filter_map(|f| model.field(f.id)?.component()).map(|w| self.map_component(w)));
            }
        }
        widgets.iter_mut().for_each(|w| w["slot"] = "widgets".into());
        let metadata = metadata("App", props);
        let (style, css) = (metadata.get("style").cloned(), metadata.get("cssClasses").cloned());
        (Node::around(metadata).id("ux_main_app").children(widgets).set("style", style).set("cssClasses", css).done(), title)
    }

    fn menu_entry(&self, entry: &MenuEntry) -> Option<Value> {
        if let Some(remote) = &entry.remote {
            return self.remote_entry(remote, &entry.label);
        }
        let entry = obj(json!({
            "label": self.t(&entry.label), "route": entry.route, "serverSideType": "", "visible": true,
            "display": entry.display.as_deref().filter(|d| *d == "cards"), "description": self.opt_t(said(entry.description.as_deref())),
            "icon": said(entry.icon.as_deref()), "image": said(entry.image.as_deref()),
            "submenus": entry.submenus.iter().filter_map(|e| self.menu_entry(e)).collect::<Vec<_>>(),
        }));
        Some(entry.into())
    }

    /// It is written when its place is known, as one of YAML.
    fn remote_entry(&self, remote: &RemoteMenu, label: &str) -> Option<Value> {
        let node = remote.node(label);
        if node.is_none() {
            self.mateu.log(&format!("A remote menu is not shown: it needs a base url, and a path or a label ('{}', '{label}')", remote.base_url));
        }
        node.map(|node| json!({REMOTE: node, "route": "", "submenus": []}))
    }

    /// The methods with `#[menu_item]` the caller may follow, in the folders they name.
    fn declared_menu(&self, app: &'static TypeMeta) -> Vec<Value> {
        let mut items = vec![];
        for action in self.offered(app, |a| a.menu_item.is_some()) {
            let Some(item) = &action.menu_item else { continue };
            let view = item.view.map(|describe| describe());
            if view.is_some_and(|v| !access::may_open(self.who(), v)) {
                continue;
            }
            let route = match view {
                Some(view) => format!("/{}", normalize_route(view.route.as_deref().unwrap_or_default())),
                None => item.route.clone().unwrap_or_else(|| format!("/{}", action.id)),
            };
            let label = item.label.clone().or(action.label.clone()).or(view.and_then(|v| v.title.clone())).unwrap_or_else(|| humanize(action.id));
            let remote = item.remote.as_ref().map(|url| RemoteMenu {
                base_url: url.clone(),
                path: Some(item.path.clone().unwrap_or_else(|| format!("/{}", action.id))),
                route: item.route.clone().unwrap_or_default(),
                consumed_route: item.consumed_route.clone().unwrap_or_default(),
                server_side_type: item.server_side_type.clone().unwrap_or_default(),
                explode: item.explode,
                hidden: item.hidden,
            });
            let entry = json!({
                "label": self.t(&label), "route": route, "serverSideType": view.map_or("", |v| v.name), "consumedRoute": route, "visible": true,
                "description": self.opt_t(said(item.description.as_deref())), "icon": said(item.icon.as_deref()), "image": said(item.image.as_deref()),
                "submenus": [],
            });
            let mut into = &mut items;
            let mut path = String::new();
            for folder in item.group.as_deref().unwrap_or_default().split('/').filter(|f| !f.is_empty()) {
                path = if path.is_empty() { folder.into() } else { format!("{path}/{folder}") };
                into = self.folder(app, into, folder, &path);
            }
            match remote {
                Some(remote) => into.extend(self.remote_entry(&remote, item.label.as_deref().or(action.label.as_deref()).unwrap_or_default())),
                None => into.push(obj(entry).into()),
            }
        }
        items
    }

    fn folder<'v>(&self, app: &TypeMeta, items: &'v mut Vec<Value>, name: &str, path: &str) -> &'v mut Vec<Value> {
        let at = items.iter().position(|i| i["_folder"] == path).unwrap_or_else(|| {
            let look = app.menu_group.iter().find(|g| g.path.trim_matches('/') == path).and_then(|g| g.display.as_deref());
            let mut folder = json!({"_folder": path, "label": self.t(name), "route": "", "serverSideType": "", "visible": true, "submenus": []});
            if look.is_some_and(|l| l.eq_ignore_ascii_case("cards")) {
                folder["display"] = "cards".into();
            }
            items.push(folder);
            items.len() - 1
        });
        match &mut items[at]["submenus"] {
            Value::Array(submenus) => submenus,
            _ => unreachable!("a folder is made with its submenus"),
        }
    }

    /// The selectors of the header the caller has: the ones of the shell, and the ones its struct declares.
    pub fn selectors(&self, app: &'static TypeMeta, own: Option<&dyn AppPage>, code: &Value) -> Vec<Value> {
        let mut selectors: Vec<Value> = array(code, "contextSelectors").iter().map(|s| self.selector(s)).collect();
        selectors.extend(self.declared_selectors(app, own));
        selectors
    }

    fn declared_selectors(&self, app: &'static TypeMeta, own: Option<&dyn AppPage>) -> Vec<Value> {
        let one = |action: &crate::meta::ActionMeta| {
            let label = action.app_context.as_ref().and_then(|c| c.label.as_deref()).or(action.label.as_deref());
            let offered = action.returns.as_ref().map(choices).unwrap_or_default();
            let options: Value = if offered.is_empty() {
                serde_json::to_value(own.map(|a| a.context_options(action.id)).unwrap_or_default()).unwrap_or_default()
            } else {
                offered.iter().map(|c| json!({"value": c.value, "label": c.label.map_or_else(|| humanize_constant(c.value), String::from)})).collect()
            };
            let mut out = json!({"fieldName": action.id, "label": label.map_or_else(|| humanize(action.id), |l| self.t(l)), "options": options});
            if let Some(chosen) = action.app_context.as_ref().and_then(|c| c.default_value.as_deref()).filter(|v| !v.is_empty()) {
                out["defaultValue"] = chosen.into();
            }
            out
        };
        self.offered(app, |a| a.app_context.is_some()).map(one).collect()
    }

    fn selector(&self, selector: &Value) -> Value {
        let mut out = selector.clone();
        let name = selector["fieldName"].as_str().unwrap_or_default();
        out["label"] = selector["label"].as_str().map_or_else(|| humanize(name), |l| self.t(l)).into();
        for option in out["options"].as_array_mut().into_iter().flatten() {
            let label = option["label"].as_str().or(option["value"].as_str()).unwrap_or_default();
            option["label"] = self.t(label).into();
        }
        obj(out).into()
    }

    fn header_action(&self, action: &Value, mount: &str) -> Value {
        let mut out = obj(action.clone());
        out.insert("label".into(), self.t(action["label"].as_str().unwrap_or_default()).into());
        if let Some(route) = action["route"].as_str() {
            out.insert("route".into(), format!("{mount}{}", joined("", below(mount, route))).into());
        }
        if let Some(children) = action["children"].as_array() {
            out.insert("children".into(), children.iter().map(|c| self.header_action(c, mount)).collect());
        }
        out.into()
    }
}

fn array<'v>(of: &'v Value, name: &str) -> &'v [Value] {
    of[name].as_array().map_or(&[], Vec::as_slice)
}

/// A key that goes somewhere or does something; `None` for one that does neither.
pub(crate) fn shortcut(shortcut: &Value, mount: &str) -> Option<Value> {
    let text = |name: &str| said(shortcut[name].as_str()).map(str::trim);
    let (key, code, route, action) = (text("key"), text("code"), text("route"), text("actionId"));
    if (key.is_none() && code.is_none()) || (route.is_none() && action.is_none()) {
        return None;
    }
    let absolute = route.map(|r| if !mount.is_empty() && below(mount, r) != r { r.to_string() } else { joined(mount, r) });
    let label = text("label").map(String::from).unwrap_or_else(|| match route {
        Some(route) => match route.trim_end_matches('/').rsplit('/').next() {
            Some(segment) if !segment.is_empty() => humanize_constant(segment),
            _ => "Home".into(),
        },
        None => humanize_constant(action.unwrap_or_default()),
    });
    Some(obj(json!({"key": key.map(str::to_lowercase), "label": label, "route": absolute, "actionId": action, "code": code})).into())
}

/// Where a remote entry waits for its place.
const REMOTE: &str = "_remote";

impl Drawing<'_> {
    /// The entries as they are under the app: their absolute routes, and which app they are of.
    fn mounted(&self, items: &mut [Value], mount: &str, app: &str, prefix: &str) {
        for item in items {
            if let Some(remote) = item.get(REMOTE) {
                *item = self.shell_entry(remote, mount, prefix);
                continue;
            }
            let Some(item) = item.as_object_mut() else { continue };
            item.remove("_folder");
            let route = item.get("route").and_then(Value::as_str).unwrap_or_default();
            let mut inner = prefix.to_string();
            if !route.is_empty() {
                let own = below(mount, route);
                let path = if prefix.is_empty() || prefix == "/" {
                    joined("", own)
                } else if own.starts_with(&format!("{prefix}/")) {
                    own.into()
                } else {
                    joined(prefix, own)
                };
                let members: Json =
                    obj(json!({"path": path, "route": format!("{mount}{path}"), "consumedRoute": mount, "uriPrefix": mount, "serverSideType": app}));
                item.extend(members);
                inner = path;
            }
            if let Some(Value::Array(submenus)) = item.get_mut("submenus") {
                self.mounted(submenus, mount, app, &inner);
            }
        }
    }
}
