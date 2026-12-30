//! `type: AppShell`: the shell around the pages, written in YAML.

use super::nodes::is_component;
use super::routes::Mount;
use super::sources::{call_of, for_the_client};
use super::steps::commands;
use crate::component::Json;
use crate::core::app::{below, count, idle_session, joined, one_of, page_width, shortcut};
use crate::core::build::{Node, metadata, obj, on, said};
use crate::core::drawing::Drawing;
use crate::core::naming::{humanize, humanize_constant, label_id};
use crate::core::way::text_of;
use serde_json::{Value, json};

fn list(value: &Value) -> impl Iterator<Item = &Value> {
    value.as_array().into_iter().flatten().filter(|v| v.is_object())
}

fn text(value: &Value) -> Option<String> {
    (!value.is_null()).then(|| text_of(value))
}

fn trimmed(value: &Value) -> Option<&str> {
    said(value.as_str()).map(str::trim)
}

fn source(value: &Value) -> Option<Json> {
    call_of(value).map(for_the_client)
}

pub fn goes_back(shell: &Value) -> bool {
    trimmed(&shell["backLink"]) == Some("PARENT")
}

/// The call a part of the shell is fed by.
pub fn declared_source(shell: &Value, role: &str, field: &str) -> Option<Json> {
    call_of(match role {
        "notifications" => &shell["notifications"]["source"],
        "notificationsRead" => &shell["notifications"]["markRead"],
        "globalSearch" => &shell["globalSearch"]["source"],
        "contextOptions" => &list(&shell["contextSelectors"]).find(|s| s["fieldName"] == field)?["optionsSource"],
        _ => return None,
    })
}

fn relative(mount: &str, prefix: &str, path: &str) -> String {
    let own = below(mount, path);
    if prefix.is_empty() || prefix == "/" {
        joined("", own)
    } else if own.starts_with(&format!("{prefix}/")) {
        own.into()
    } else {
        joined(prefix, own)
    }
}

fn path_of(mount: &str, prefix: &str, item: &Value) -> String {
    match (text(&item["path"]), said(item["route"].as_str()).filter(|_| item["type"] == "RouteLink")) {
        (None, Some(route)) => relative(mount, prefix, route),
        (None, None) => joined(prefix, &label_id(item["label"].as_str().unwrap_or_default())),
        (Some(path), _) if item["type"] == "RemoteMenu" => {
            if path.starts_with(prefix) {
                path
            } else {
                joined(prefix, &path)
            }
        }
        (Some(path), _) => relative(mount, prefix, &path),
    }
}

fn first_route(menu: &Value) -> Option<&str> {
    list(menu).find_map(|item| if item["type"] == "RouteLink" { said(item["route"].as_str().or(item["path"].as_str())) } else { item["path"].as_str() })
}

fn variant(declared: &Value, items: &[Value]) -> String {
    let known = ["MENU_ON_LEFT", "MENU_ON_TOP", "HAMBURGER_MENU", "TABS", "TILES", "MEDIATOR"];
    match trimmed(declared).map(str::to_uppercase) {
        None if items.iter().any(|i| i["remote"] == true) => "MENU_ON_TOP".into(),
        None => "TABS".into(),
        Some(name) => crate::core::app::variant(Some(&name).filter(|n| known.contains(&n.as_str())).map(String::as_str), items),
    }
}

impl Drawing<'_> {
    fn shell_menu(&self, menu: &Value, mount: &str, prefix: &str) -> Vec<Value> {
        list(menu).map(|item| self.shell_entry(item, mount, prefix)).collect()
    }

    pub fn shell_entry(&self, item: &Value, mount: &str, prefix: &str) -> Value {
        let kind = item["type"].as_str().unwrap_or_default();
        let remote = kind == "RemoteMenu";
        let path = path_of(mount, prefix, item);
        let declared = trimmed(&item["path"]);
        let named = said(item["label"].as_str()).is_some();
        let label =
            if remote && !named { humanize_constant(declared.unwrap_or(&path).rsplit('/').next().unwrap_or_default()) } else { text_of(&item["label"]) };
        let submenu = if item["submenu"].is_null() { &item["submenus"] } else { &item["submenu"] };
        let inner = text(&item["path"]).map_or(prefix.to_string(), |own| relative(mount, prefix, &own));
        let rule = |r: &Value| {
            let action = if r["action"].is_null() { "RunAction".into() } else { text_of(&r["action"]) };
            Value::from(obj(json!({
                "filter": text_of(&r["filter"]), "action": action, "fieldName": text(&r["fieldName"]), "fieldAttribute": text(&r["fieldAttribute"]),
                "value": r["value"], "expression": text(&r["expression"]), "result": text_of(&r["result"]), "actionId": text(&r["actionId"]),
            })))
        };
        let of_remote = |name: &str| if remote { text_of(&item[name]) } else { String::new() };
        let look = &item["presentation"];
        let where_it_is = format!("/{}", declared.unwrap_or(&path).trim_matches('/'));
        obj(json!({
            "label": if label.is_empty() { label } else { self.t(&label) }, "path": path,
            "route": if remote { of_remote("route") } else { format!("{mount}{path}") },
            "consumedRoute": if remote { of_remote("consumedRoute") } else { mount.into() }, "serverSideType": of_remote("serverSideType"),
            "uriPrefix": mount, "visible": item["hidden"] != true, "separator": on(kind == "MenuSeparator"), "remote": on(remote),
            "baseUrl": text(&item["baseUrl"]).filter(|_| remote), "explode": on(remote && item["explode"] == true),
            "routePrefix": (remote && where_it_is != "/").then_some(where_it_is), "shellLabel": on(remote && named),
            "submenus": if kind == "Menu" { self.shell_menu(submenu, mount, &inner) } else { vec![] },
            "rules": if kind == "RuleLink" { list(&item["rules"]).map(rule).collect() } else { vec![] },
            "icon": text(&item["icon"]).or(text(&look["icon"])), "image": text(&look["image"]),
            "display": one_of(look["display"].as_str(), &["cards"]), "description": self.opt_t(said(item["description"].as_str())),
        }))
        .into()
    }

    fn shell_action(&self, action: &Value, mount: &str) -> Value {
        let route = action["route"].as_str().map(|r| format!("{mount}{}", joined("", below(mount, r))));
        let children = action["children"].is_array().then(|| list(&action["children"]).map(|c| self.shell_action(c, mount)).collect::<Vec<_>>());
        obj(json!({
            "actionId": text(&action["actionId"]), "label": self.t(&text_of(&action["label"])), "icon": text(&action["icon"]), "route": route,
            "children": children,
        }))
        .into()
    }

    pub(crate) fn shell_selector(&self, selector: &Value) -> Value {
        let name = text_of(&selector["fieldName"]);
        let option = |o: &Value| json!({"value": text_of(&o["value"]), "label": self.t(&text(&o["label"]).unwrap_or_else(|| text_of(&o["value"])))});
        let label = said(selector["label"].as_str()).map_or_else(|| humanize(&name), |l| self.t(l));
        let options: Vec<_> = list(&selector["options"]).map(option).collect();
        obj(json!({"fieldName": name, "label": label, "options": options, "optionsSource": source(&selector["optionsSource"])})).into()
    }

    /// The shell; `start` opens it on a route instead of its home.
    pub fn authored_shell(&self, shell: &Value, mount: &Mount, start: Option<&str>) -> Value {
        let at = if mount.base.is_empty() { String::new() } else { format!("/{}", mount.base) };
        let items = self.shell_menu(&shell["menu"], &at, "");
        let flag = |name: &str| on(shell[name] == true);
        let (ai, sources) = (&shell["ai"], &self.mateu.definitions().specs.sources);
        let (notifications, search) = (&shell["notifications"], &shell["globalSearch"]);
        let selectors: Vec<_> = list(&shell["contextSelectors"]).map(|s| self.shell_selector(s)).collect();
        let actions: Vec<_> = list(&shell["headerActions"]).map(|a| self.shell_action(a, &at)).collect();
        let command_center = shell["commandCenter"] == true || shell["chromeless"] == true;
        let home = start.or(said(shell["homeRoute"].as_str())).or(mount.home.as_deref()).or_else(|| first_route(&shell["menu"])).unwrap_or("_no_home_route");
        let needed = [
            ("command-center", command_center),
            ("context-selectors", !selectors.is_empty()),
            ("global-search", search.is_object()),
            ("header-actions", !actions.is_empty()),
            ("notifications", notifications.is_object()),
            ("rest-sources", !sources.is_empty()),
            ("sse", trimmed(&ai["sse"]).is_some()),
        ];
        let flow = |a: &Value| {
            let commands = commands(a["steps"].as_array().map_or(&[], Vec::as_slice), true);
            Some(Value::from(obj(json!({"id": trimmed(&a["id"])?, "validationRequired": false, "commands": (!commands.is_empty()).then_some(commands)}))))
        };
        let header_value = |v: &Value| Value::from(obj(json!({"id": text_of(&v["id"]), "label": trimmed(&v["label"]), "value": text(&v["value"])})));
        let warning = shell["idleWarningSeconds"].as_i64();
        let props = json!({
            "title": self.t(&text_of(&shell["title"])), "subtitle": self.opt_t(text(&shell["subtitle"]).as_deref()),
            "variant": variant(&shell["variant"], &items), "layout": text(&shell["layout"]).unwrap_or("SINGLE_SLOT".into()),
            "totalMenuOptions": count(&items), "menu": items, "route": text(&shell["route"]), "rootRoute": at, "homeRoute": home,
            "homeConsumedRoute": at, "homeBaseUrl": "", "logo": text(&shell["logo"]), "favicon": text(&shell["favicon"]),
            "drawerClosed": flag("drawerClosed"), "noBreadcrumbs": on(goes_back(shell)), "style": text(&shell["style"]),
            "cssClasses": text(&shell["cssClasses"]), "accentColor": trimmed(&shell["accentColor"]), "pageWidth": page_width(shell["pageWidth"].as_str()),
            "density": one_of(shell["density"].as_str(), &["compact", "dense"]), "densityToggle": flag("densityToggle"),
            "sseUrl": text(&ai["sse"]), "mcpUrl": text(&ai["mcp"]), "uploadUrl": text(&ai["upload"]), "followLabel": trimmed(&ai["followLabel"]),
            "followingLabel": trimmed(&ai["followingLabel"]), "conversationsUrl": trimmed(&ai["conversations"]), "themeToggle": flag("themeToggle"),
            "defaultColorScheme": one_of(shell["defaultColorScheme"].as_str(), &["light", "dark"]), "commandCenterEnabled": on(command_center),
            "chromeless": flag("chromeless"), "accessKeys": flag("accessKeys"), "webMcp": flag("webMcp"), "mobileQr": flag("mobileQr"),
            "contextSelectors": selectors, "contextActions": actions, "notificationsEnabled": on(notifications.is_object()),
            "notificationsSource": source(&notifications["source"]), "notificationsReadSource": source(&notifications["markRead"]),
            "globalSearchEnabled": on(search.is_object()), "globalSearchSource": source(&search["source"]),
            "actions": list(&shell["actions"]).filter_map(flow).collect::<Vec<_>>(), "restSources": sources.wire(None),
            "shortcuts": list(&shell["shortcuts"]).filter_map(|s| shortcut(s, &at)).collect::<Vec<_>>(),
            "headerValues": self.header_values(list(&shell["headerValues"]).filter(|v| !v["id"].is_null()).map(header_value).collect(), flag("liveUpdates").is_some()),
            "liveUpdates": flag("liveUpdates"), "presence": flag("presence"), "savedViewsOnServer": on(self.keeps_views()),
            "idleSession": idle_session(shell["idleTimeoutMinutes"].as_f64(), warning, shell["idleSignOutUrl"].as_str(), &at),
            "requiredCapabilities": needed.iter().filter(|(_, needed)| *needed).map(|(name, _)| *name).collect::<Vec<_>>(),
        });
        let widget = |w: &Value| {
            let mut drawn = self.authored(w);
            drawn["slot"] = "widgets".into();
            drawn
        };
        let widgets: Vec<Value> = list(&shell["widgets"]).filter(|w| is_component(w)).map(widget).collect();
        let look = |name: &str| text(&shell[name]);
        Node::around(metadata("App", props))
            .id("ux_main_app")
            .children(widgets.into_iter().map(super::nodes::painted).collect())
            .set("style", look("style"))
            .set("cssClasses", look("cssClasses"))
            .done()
    }
}
