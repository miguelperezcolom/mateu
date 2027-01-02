//! What is around the form: buttons, key figures, badges, banners, rules and triggers.

use super::access;
use super::build::{obj, on, said};
use super::drawing::Drawing;
use super::fields::NESTED_ACTION;
use super::naming::{action_id, humanize};
use crate::Model;
use crate::component::{Component, Json};
use crate::meta::{ActionMeta, FieldMeta, Kind, TypeMeta};
use serde_json::{Value, json};

/// When a button can be used, from what it says about the selection and its own condition.
#[derive(Debug, Default, PartialEq)]
pub struct Enablement {
    pub enabled_when: Option<String>,
    pub disabled_reason: Option<String>,
    pub needs_rows: bool,
}

struct Look<'t> {
    section: Option<&'t str>,
    enabled_when: Option<&'t str>,
    visible_when: Option<&'t str>,
    disabled_reason: Option<&'t str>,
    confirm: Option<&'t str>,
    selection: Option<&'t str>,
}

/// The same options are in three attributes: the first that says something wins.
fn look(action: &ActionMeta) -> Look<'_> {
    let (toolbar, list, button) = (action.toolbar.as_ref(), action.list_toolbar_button.as_ref(), action.button.as_ref());
    macro_rules! first {
        ($member:ident) => {
            said(toolbar.and_then(|t| t.$member.as_deref()))
                .or(said(list.and_then(|t| t.$member.as_deref())))
                .or(said(button.and_then(|t| t.$member.as_deref())))
        };
    }
    Look {
        section: first!(section),
        enabled_when: first!(enabled_when),
        visible_when: first!(visible_when),
        disabled_reason: first!(disabled_reason),
        confirm: first!(confirm),
        selection: first!(selection),
    }
}

pub fn enablement(action: &ActionMeta) -> Enablement {
    let look = look(action);
    let (condition, reason) = match look.selection {
        Some("none") => ("selectionCount == 0", "Clear the selection first"),
        Some("one") => ("selectionCount == 1", "Select one row"),
        Some("many") => ("selectionCount >= 1", "Select at least one row"),
        _ => {
            return Enablement {
                enabled_when: look.enabled_when.map(String::from),
                disabled_reason: look.disabled_reason.map(String::from),
                needs_rows: false,
            };
        }
    };
    Enablement {
        enabled_when: Some(look.enabled_when.map_or_else(|| condition.into(), |own| format!("({condition}) && ({own})"))),
        disabled_reason: look.disabled_reason.or(look.enabled_when.is_none().then_some(reason)).map(String::from),
        needs_rows: look.selection == Some("many"),
    }
}

pub fn add_look(button: &mut Value, action: &ActionMeta) {
    let look = look(action);
    let when = enablement(action);
    let members = json!({
        "section": look.section, "enabledWhen": when.enabled_when, "visibleWhen": look.visible_when, "disabledReason": when.disabled_reason,
        "confirm": look.confirm, "rowsSelectedRequired": on(when.needs_rows),
    });
    if let Some(button) = button.as_object_mut() {
        button.extend(obj(members));
    }
}

pub fn implied_style(id: &str) -> Option<&'static str> {
    match id {
        "save" | "create" => Some("primary"),
        "back" | "backToList" => Some("tertiary"),
        _ if id.starts_with("cancel") => Some("tertiary"),
        _ => None,
    }
}

/// How a button takes part in a group of them.
struct Place<'t> {
    group: Option<&'t str>,
    primary: bool,
    separator: bool,
}

/// The buttons of a group, each with whether it is the one of a split button.
struct Together<'t> {
    group: Option<&'t str>,
    separator: bool,
    members: Vec<(bool, Value)>,
}

impl Together<'_> {
    fn into_button(mut self) -> Value {
        let Some(group) = self.group else { return self.members.remove(0).1 };
        let primary = self.members.iter().position(|(primary, _)| *primary).map(|i| self.members.remove(i).1);
        let mut menu = match primary {
            Some(mut button) => {
                button["split"] = true.into();
                button
            }
            None => json!({"type": "Button", "label": group_label(group), "actionId": ""}),
        };
        let mut rest: Vec<_> = self.members.into_iter().map(|(_, button)| button).collect();
        rest.iter_mut().for_each(|b| b["separatorBefore"] = Value::Null);
        menu["children"] = rest.into();
        menu["separatorBefore"] = json!(on(self.separator));
        menu
    }
}

fn grouped(buttons: Vec<(Place, Value)>) -> Vec<Value> {
    let mut out: Vec<Together> = vec![];
    for (place, button) in buttons {
        let group = said(place.group);
        match out.iter_mut().find(|t| group.is_some() && t.group == group) {
            Some(together) => together.members.push((place.primary, button)),
            None => out.push(Together { group, separator: place.separator, members: vec![(place.primary, button)] }),
        }
    }
    out.into_iter().map(Together::into_button).collect()
}

fn group_label(group: &str) -> String {
    let mut chars = group.chars();
    let head: String = chars.next().into_iter().flat_map(char::to_uppercase).collect();
    head + &chars.as_str().replace('_', " ").to_lowercase()
}

impl Drawing<'_> {
    /// The actions of a type the caller may see, by order of declaration.
    pub fn offered<'t>(&self, owner: &'t TypeMeta, which: impl Fn(&ActionMeta) -> bool) -> impl Iterator<Item = &'t ActionMeta> {
        owner.actions.iter().filter(move |a| which(a) && access::may_see(self.who(), a))
    }

    pub fn button(&self, action: &ActionMeta) -> Value {
        let own = action.button.as_ref().and_then(|b| b.label.as_deref()).or(action.label.as_deref());
        let mut out = json!({
            "type": "Button", "label": self.t(&own.map_or_else(|| humanize(action.id), String::from)), "actionId": action.id,
            "buttonStyle": implied_style(action.id), "shortcut": action.shortcut(),
            "disabled": on(!access::may_run(self.who(), action)),
        });
        add_look(&mut out, action);
        out
    }

    pub fn toolbar_button(&self, action: &ActionMeta) -> Value {
        let toolbar = action.toolbar.clone().unwrap_or_default();
        let set = |v: &Option<String>| said(v.as_deref()).filter(|v| *v != "none").map(String::from);
        let own = toolbar.label.as_deref().or(action.label.as_deref());
        let mut out = json!({
            "type": "Button", "label": self.t(&own.map_or_else(|| humanize(action.id), String::from)), "actionId": action.id,
            "buttonStyle": set(&toolbar.button_style), "color": set(&toolbar.color), "size": set(&toolbar.size),
            "separatorBefore": on(toolbar.separator_before), "shortcut": action.shortcut(),
            "disabled": on(!access::may_run(self.who(), action)),
        });
        add_look(&mut out, action);
        out
    }

    /// The buttons of the page's toolbar with their actions, before they are grouped.
    pub fn page_buttons(&self, page: &dyn Model, toolbar: bool) -> Vec<(&'static ActionMeta, Value)> {
        let hooks = page.hooks();
        let which = move |a: &ActionMeta| if toolbar { a.toolbar.is_some() } else { a.button.is_some() && a.toolbar.is_none() && a.for_grid().is_none() };
        let mut actions: Vec<_> = self.offered(page.meta(), which).filter(|a| !hooks.is_hidden(a.id)).collect();
        actions.sort_by_key(|a| if toolbar { a.toolbar.as_ref().map_or(0, |t| t.order) } else { a.button.as_ref().map_or(0, |b| b.order) });
        let drawn = |a: &'static ActionMeta| {
            let mut button = if toolbar { self.toolbar_button(a) } else { self.button(a) };
            if hooks.is_disabled(a.id) {
                button["disabled"] = true.into();
            }
            (a, button)
        };
        actions.into_iter().map(drawn).collect()
    }

    pub fn grouped(&self, buttons: Vec<(&ActionMeta, Value)>, toolbar: bool) -> Vec<Value> {
        let place = |a: &ActionMeta| {
            let (t, b) = (a.toolbar.as_ref().filter(|_| toolbar), a.button.as_ref().filter(|_| !toolbar));
            let group = t.and_then(|t| t.group.clone()).or(b.and_then(|b| b.group.clone()));
            (group, t.is_some_and(|t| t.group_primary), t.is_some_and(|t| t.separator_before))
        };
        let placed: Vec<_> = buttons.into_iter().map(|(a, b)| (place(a), b)).collect();
        let (places, buttons): (Vec<_>, Vec<_>) = placed.into_iter().unzip();
        let refs = places.iter().map(|(g, p, s)| Place { group: g.as_deref(), primary: *p, separator: *s });
        grouped(refs.zip(buttons).collect())
    }

    /// The buttons over a list, shown when rows of it are selected.
    pub fn bulk_actions(&self, field: &FieldMeta, page: &dyn Model) -> Option<Vec<Value>> {
        let mut actions: Vec<_> = self.offered(page.meta(), |a| a.for_grid() == Some(field.id)).collect();
        actions.sort_by_key(|a| a.button.as_ref().map_or(0, |b| b.order));
        let drawn = |a| {
            let mut button = self.button(a);
            if !self.prefix.is_empty() {
                button["actionId"] = format!("{NESTED_ACTION}{}{}", self.prefix, a.id).into();
            }
            (a, button)
        };
        (!actions.is_empty()).then(|| self.grouped(actions.into_iter().map(drawn).collect(), false))
    }

    /// A button built in code, in a toolbar.
    pub fn supplied_button(&self, button: &Component) -> Json {
        let mut out = self.map_component(button)["metadata"].as_object().cloned().unwrap_or_default();
        if out.get("color").is_some_and(|c| c == "normal") {
            out.remove("color");
        }
        let id = out.get("actionId").and_then(Value::as_str).unwrap_or_default().to_string();
        if let Some(style) = implied_style(&id)
            && !out.contains_key("buttonStyle")
        {
            out.insert("buttonStyle".into(), style.into());
        }
        if !out.contains_key("color") && (id == "delete" || id.starts_with("delete-")) {
            out.insert("color".into(), "error".into());
        }
        out
    }

    pub fn banners(&self, page: &dyn Model) -> Vec<Value> {
        let one = |theme: &str, title: &str, description: Option<&str>, closeable: bool, seconds: i64| {
            json!({
                "theme": theme, "title": title, "description": description, "hasIcon": false, "hasCloseButton": on(closeable),
                "timeoutSeconds": (seconds > 0).then_some(seconds),
            })
        };
        if let Some(own) = page.hooks().banners() {
            return own.iter().map(|b| one(&b.theme, &b.title, said(Some(&b.description)), b.closeable, b.timeout_seconds)).collect();
        }
        let declared = |a: &ActionMeta| {
            let banner = a.banner.as_ref()?;
            let text = page.read(a.id);
            let theme = banner.theme.as_deref().unwrap_or("INFO");
            Some(one(theme, &banner.title, text.as_ref().and_then(Value::as_str), banner.closeable, banner.timeout_seconds.unwrap_or(0)))
        };
        self.offered(page.meta(), |a| a.banner.is_some()).filter_map(declared).collect()
    }

    pub fn key_figures(&self, page: &dyn Model) -> Vec<Value> {
        let tone = |name: &str| page.hooks().tone_of(name).filter(|t| !t.is_empty() && t != "none");
        let methods = self.offered(page.meta(), |a| a.kpi.is_some()).map(|a| {
            let title = said(a.kpi.as_deref());
            json!({"type": "KPIDto", "title": title, "text": figure(&page.read(a.id).unwrap_or_default()), "tone": tone(a.id)})
        });
        let fields = page.meta().fields.iter().filter(|f| f.kpi.is_some() && access::may_read(self.who(), f)).map(|f| {
            let data_type = match f.kind {
                Kind::Date => Some("date"),
                Kind::DateTime => Some("dateTime"),
                Kind::Time => Some("time"),
                _ => f.money.then_some("money"),
            };
            let value = page.field(f.id).map(|v| v.to_wire()).unwrap_or_default();
            json!({"type": "KPIDto", "title": said(f.kpi.as_deref()), "text": figure(&value), "dataType": data_type, "tone": tone(f.id)})
        });
        methods.chain(fields).collect()
    }

    pub fn badges(&self, page: &dyn Model) -> Vec<Value> {
        if let Some(own) = page.hooks().header_badges() {
            let shown = own.iter().filter_map(|b| Some((said(b.text("text"))?, b)));
            let one = |(text, b): (&str, &Component)| {
                let pill = self.map_component(b)["metadata"]["pill"] == true && b.props.iter().any(|(n, _)| n == "pill");
                json!({"type": "Badge", "text": text, "color": said(b.text("color")).unwrap_or("normal"), "pill": on(pill)})
            };
            return shown.map(one).collect();
        }
        let one = |f: &FieldMeta| {
            let badge = f.header_badge.as_ref().filter(|_| access::may_read(self.who(), f))?;
            let value = page.field(f.id)?.to_wire();
            let text = match value {
                Value::Bool(true) => badge.label.clone().or(f.label.clone()).unwrap_or_else(|| humanize(f.id)),
                Value::Bool(false) | Value::Null => return None,
                value => figure(&value),
            };
            (!text.trim().is_empty()).then(|| json!({"type": "Badge", "text": text, "color": badge.color, "pill": true}))
        };
        page.meta().fields.iter().filter_map(one).collect()
    }

    pub fn fabs(&self, owner: &TypeMeta) -> Vec<Value> {
        let mut fabs: Vec<_> = self.offered(owner, |a| a.fab.is_some()).filter_map(|a| Some((a.id, a.fab.as_ref()?))).collect();
        fabs.sort_by_key(|(_, f)| f.order);
        let one = |(id, f): (&str, &crate::meta::Fab)| {
            json!({
                "icon": f.icon, "actionId": id, "label": said(f.label.as_deref()).map_or_else(|| humanize(id), String::from),
                "buttonStyle": said(f.button_style.as_deref()).unwrap_or("primary"),
            })
        };
        fabs.into_iter().map(one).collect()
    }

    pub fn timestamp(&self, page: &dyn Model) -> Option<String> {
        let field = page.meta().fields.iter().find(|f| f.timestamp.is_some())?;
        let value = page.field(field.id)?.to_wire();
        if !access::may_read(self.who(), field) || value.is_null() {
            return None;
        }
        let prefix = field.timestamp.as_deref().unwrap_or_default();
        Some(format!("{prefix} {}", figure(&value)).trim_start().to_string())
    }

    pub fn rules(&self, page: &dyn Model) -> Vec<Value> {
        let owner = page.meta();
        let mut out: Vec<Value> = owner
            .rule
            .iter()
            .map(|r| {
                json!({
                    "filter": r.filter, "action": r.action, "result": r.result.as_deref().unwrap_or("Continue"), "fieldName": r.field_name,
                    "fieldAttribute": r.field_attribute, "value": r.value, "expression": r.expression, "actionId": r.action_id,
                })
            })
            .collect();
        let set = |id: &str, attribute: &str, expression: &str| json!({"filter": "true", "action": "SetDataValue", "fieldName": id, "fieldAttribute": attribute, "expression": expression, "result": "Continue"});
        // A wizard shows one step: the rules are those of the fields on the screen.
        let fields = owner.fields.iter().filter(|f| page.facets().wizard.is_none() || self.step.is_none_or(|step| f.step.unwrap_or(1) == step));
        let fields: Vec<_> = fields.collect();
        for f in &fields {
            if f.disabled.is_some() || !access::holds(self.who().identity, f.disabled_unless.as_ref()) {
                out.push(set(f.id, "disabled", said(f.disabled.as_deref()).unwrap_or("true")));
            }
        }
        out.extend(fields.iter().filter(|f| page.hooks().is_disabled(f.id)).map(|f| set(f.id, "disabled", "true")));
        out.extend(fields.iter().filter_map(|f| Some(set(f.id, "hidden", f.hidden_when()?))));
        out.extend(page.hooks().rules().into_iter().filter_map(|mut r| {
            r.result.get_or_insert(Box::new(crate::wire::RuleResultDto::Continue));
            serde_json::to_value(r).ok()
        }));
        out
    }

    pub fn triggers(&self, owner: &TypeMeta) -> Vec<Value> {
        let mut out: Vec<Value> = owner
            .trigger
            .iter()
            .map(|t| {
                let id = action_id(&t.action);
                let called = t.called_action.as_deref().map(action_id);
                match t.on.as_str() {
                    "OnSuccess" => {
                        json!({"type": "OnSuccess", "actionId": id, "calledActionId": called, "condition": t.condition, "timeoutMillis": t.timeout_millis, "background": t.background})
                    }
                    "OnError" => json!({"type": "OnError", "actionId": id, "calledActionId": called, "condition": t.condition}),
                    "OnValueChange" => json!({"type": "OnValueChange", "actionId": id, "propertyName": t.property_name, "condition": t.condition}),
                    "OnCustomEvent" => json!({"type": "OnCustomEvent", "eventName": t.event_name, "actionId": id, "source": "SELF", "condition": t.condition}),
                    _ => {
                        json!({"type": "OnLoad", "actionId": id, "timeoutMillis": t.timeout_millis, "times": t.times.unwrap_or(1), "condition": t.condition, "background": t.background})
                    }
                }
            })
            .collect();
        out.extend(owner.subscribe_to.iter().map(|s| {
            json!({
                "type": "OnCustomEvent", "eventName": s.event, "actionId": action_id(&s.action), "source": s.source.as_deref().unwrap_or("DOCUMENT"),
                "from": said(s.from.as_deref()), "condition": said(s.condition.as_deref()),
            })
        }));
        if let Some(save) = &owner.auto_save {
            let id = action_id(save.action.as_deref().unwrap_or("save"));
            out.push(json!({"type": "AutoSave", "actionId": id, "debounceMillis": save.debounce_millis.unwrap_or(800)}));
        }
        out.into_iter().map(|t| obj(t).into()).collect()
    }
}

/// The actions the page starts by itself.
pub fn triggered(owner: &TypeMeta) -> Vec<String> {
    let mut out: Vec<String> = vec![];
    for t in &owner.trigger {
        out.push(action_id(&t.action));
        if matches!(t.on.as_str(), "OnSuccess" | "OnError") {
            out.extend(t.called_action.as_deref().map(action_id));
        }
    }
    out.extend(owner.subscribe_to.iter().map(|s| action_id(&s.action)));
    out.extend(owner.auto_save.iter().map(|s| action_id(s.action.as_deref().unwrap_or("save"))));
    let mut seen = std::collections::HashSet::new();
    out.retain(|id| !id.is_empty() && seen.insert(id.clone()));
    out
}

fn figure(value: &Value) -> String {
    match value {
        Value::Null => String::new(),
        Value::String(text) => text.clone(),
        value => value.to_string(),
    }
}
