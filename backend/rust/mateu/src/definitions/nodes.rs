//! The components of a definition, on the wire. A definition already speaks the wire's names, so most of a node goes as
//! it is; what is here is where it does not.

use super::sources::{call_of, for_the_client};
use super::steps::commands;
use super::{header, templates};
use crate::component::Json;
use crate::core::build::{Node, metadata, obj, on, said};
use crate::core::drawing::Drawing;
use crate::core::naming::label_id;
use crate::core::way::text_of;
use serde_json::{Value, json};

pub fn is_component(node: &Value) -> bool {
    node["type"].is_string()
}

/// The member with the children, where it has a name of its own.
fn children_member(kind: &str) -> Option<&'static str> {
    Some(match kind {
        "HeroSection" | "DashboardPanel" | "Tab" | "Notice" | "DropZone" => "content",
        "DashboardLayout" => "items",
        "Scoreboard" => "metrics",
        "TabLayout" => "tabs",
        _ => return None,
    })
}

/// Members that hold a map: one of them may have a `type` and be no component.
const MAPS: [&str; 10] = ["attributes", "on", "data", "parameters", "itemData", "state", "appState", "initialValue", "payload", "recordSwitcher"];
const ENVELOPE: [&str; 5] = ["id", "style", "cssClasses", "slot", "sizing"];
const OF_THE_PAGE: [&str; 4] = ["type", "actions", "confirmOnNavigationIfDirty", "templateValues"];

fn list(value: &Value) -> &[Value] {
    value.as_array().map_or(&[], Vec::as_slice)
}

fn components(value: &Value) -> impl Iterator<Item = &Value> {
    list(value).iter().filter(|c| is_component(c))
}

fn blank(value: &Value) -> bool {
    value.is_null() || value.as_str().is_some_and(|t| t.trim().is_empty())
}

/// `HH:mm`, without the seconds it may be written with.
fn hour(time: &str) -> String {
    time.chars().take(5).collect()
}

/// The members of `node` that are there, of these.
fn picked(node: &Json, names: &[&str]) -> Json {
    names.iter().filter_map(|n| Some((n.to_string(), node.get(*n).filter(|v| !v.is_null())?.clone()))).collect()
}

/// Metadata with nothing but what the definition says.
fn bare(kind: &str, props: impl Into<Value>) -> Json {
    let mut out = Json::from_iter([("type".to_string(), kind.into())]);
    out.extend(obj(props.into()));
    out
}

fn enveloped(node: &Json, metadata: Json) -> Node {
    ENVELOPE.iter().fold(Node::around(metadata), |out, name| out.set(name, node.get(*name).filter(|v| !v.is_null()).cloned()))
}

/// `Invoice` → `vaadin:invoice`: an icon by its name in the catalogue.
fn icon_key(icon: &Value) -> Value {
    let Some(name) = icon.as_str().filter(|n| n.starts_with(|c: char| c.is_ascii_uppercase()) && n.chars().all(|c| c.is_ascii_alphanumeric())) else {
        return icon.clone();
    };
    match name {
        "None" => return "".into(),
        "Chart3d" => return "vaadin:chart-3d".into(),
        _ => {}
    }
    let chars: Vec<char> = name.chars().collect();
    let mut out = "vaadin:".to_string();
    for (i, c) in chars.iter().enumerate() {
        let next_lower = chars.get(i + 1).is_some_and(char::is_ascii_lowercase);
        if i > 0 && c.is_ascii_uppercase() && (!chars[i - 1].is_ascii_uppercase() || next_lower) {
            out.push('-');
        }
        out.push(c.to_ascii_lowercase());
    }
    out.into()
}

/// A button that goes to a route, one that runs an action, or one that does nothing.
fn authored_button(node: &Json) -> Json {
    let mut out = node.clone();
    let target = out.shift_remove("actionable").filter(|a| !a.is_null());
    if let Some(target) = &target
        && target["type"] == "RouteLink"
        && !blank(&target["route"])
    {
        out.insert("route".into(), target["route"].clone());
    }
    if out.get("actionId").is_none_or(blank) {
        out.remove("actionId");
        if let (Some(_), Some(label)) = (target, node.get("label").and_then(Value::as_str)) {
            out.insert("actionId".into(), label_id(label).into());
        }
    }
    out
}

type Member<'m> = &'m dyn Fn(&Json) -> Json;

/// A group of buttons is a button with children; one with a main button, that button with the rest beside it.
fn button_group(group: &Json, member: Member) -> Json {
    let of = |name: &str| group.get(name).unwrap_or(&Value::Null);
    let mut children: Vec<Value> = components(of("buttons")).filter_map(Value::as_object).map(|b| member(b).into()).collect();
    group_items(of("items"), None, member, &mut children);
    let separated = |v: &Value| v["separatorBefore"] == true;
    let mut out = match of("primary").as_object().filter(|p| p.get("type").is_some_and(Value::is_string)) {
        Some(primary) => {
            let mut out = member(primary);
            out.insert("children".into(), children.into());
            out.insert("split".into(), true.into());
            if of("separatorBefore") == true || separated(of("primary")) {
                out.insert("separatorBefore".into(), true.into());
            }
            out
        }
        None => obj(json!({
            "type": "Button", "label": of("label"), "iconOnLeft": of("iconOnLeft"), "iconOnRight": of("iconOnRight"),
            "separatorBefore": on(of("separatorBefore") == true), "children": children,
        })),
    };
    for name in ["section", "visibleWhen", "enabledWhen", "disabledReason"] {
        if !blank(of(name)) {
            out.insert(name.into(), of(name).clone());
        }
    }
    out
}

fn group_items(items: &Value, section: Option<&str>, member: Member, out: &mut Vec<Value>) {
    let mut separated = false;
    for item in components(items) {
        let Some(node) = item.as_object() else { continue };
        let mut added = match item["type"].as_str().unwrap_or_default() {
            "MenuSeparator" => {
                separated = true;
                continue;
            }
            "ActionSection" => {
                let mut nested = vec![];
                group_items(&item["items"], said(item["label"].as_str()), member, &mut nested);
                nested
            }
            "ButtonGroup" => vec![button_group(node, member).into()],
            "Button" => vec![member(node).into()],
            _ => continue,
        };
        if item["type"] != "ActionSection"
            && let (Some(section), Some(button)) = (section, added[0].as_object_mut())
        {
            button.entry("section").or_insert(section.into());
        }
        if separated && let Some(first) = added.first_mut() {
            first["separatorBefore"] = true.into();
            separated = false;
        }
        out.append(&mut added);
    }
}

/// What a field is sent with besides what its definition says: its attributes are pairs, in order.
fn attributes(node: &Json) -> Option<Value> {
    let mut out = Json::new();
    match node.get("attributes") {
        Some(Value::Array(pairs)) => out.extend(pairs.iter().filter(|p| !p["key"].is_null()).map(|p| (text_of(&p["key"]), text_of(&p["value"]).into()))),
        Some(Value::Object(map)) => out.extend(map.iter().filter(|(_, v)| !v.is_null()).map(|(k, v)| (k.clone(), text_of(v).into()))),
        _ => {}
    }
    if node.get("stereotype").is_some_and(|s| s == "multilingual") {
        let declared = out.shift_remove("languages").map(|l| text_of(&l)).unwrap_or_default();
        let languages: Vec<_> = declared.split(',').map(str::trim).filter(|l| !l.is_empty()).collect();
        out.insert("languages".into(), if languages.is_empty() { "en".into() } else { languages.join(",").into() });
    }
    (!out.is_empty()).then(|| out.into_iter().map(|(key, value)| json!({"key": key, "value": value})).collect())
}

fn column(mut props: Json) -> Json {
    let text = |name: &str, default: &str| said(props.get(name).and_then(Value::as_str)).unwrap_or(default).to_string();
    let (data_type, stereotype) = (text("dataType", "string"), text("stereotype", "regular"));
    let align = match data_type.as_str() {
        "integer" | "number" | "money" => Some("end"),
        _ if stereotype == "money" => Some("end"),
        "bool" => Some("center"),
        _ => None,
    };
    if props.get("align").is_none_or(blank) {
        props.insert("align".into(), align.into());
    }
    if props.get("line").is_some_and(|l| l.as_i64().is_none_or(|l| l <= 1)) {
        props.remove("line");
    }
    for name in ["tones", "valueLabels"] {
        if props.get(name).is_some_and(|v| v.as_array().is_some_and(Vec::is_empty) || v.as_object().is_some_and(Json::is_empty)) {
            props.remove(name);
        }
    }
    let sized = props.get("width").is_some_and(|w| !w.is_null());
    let wide = props.get("autoWidth") == Some(&Value::Bool(true)) || !sized;
    props.insert("dataType".into(), data_type.into());
    props.insert("stereotype".into(), stereotype.into());
    props.insert("autoWidth".into(), wide.into());
    metadata("GridColumn", props)
}

fn data_page(page: &Value, item: impl Fn(&Value) -> Value) -> Option<Value> {
    page.is_object().then(|| {
        let total = if page["totalElements"].is_null() { &json!(0) } else { &page["totalElements"] };
        json!({"content": list(&page["content"]).iter().map(item).collect::<Vec<_>>(), "totalElements": total})
    })
}

/// The styles of the children of a layout that says how each one grows.
fn grown(children: &mut [Value], grows: &Value) {
    for (child, grow) in children.iter_mut().zip(list(grows)) {
        let style = child["style"].as_str().unwrap_or_default();
        child["style"] = format!("{style}flex-grow: {};", text_of(grow)).into();
    }
}

/// Marks what takes no place on the page. It is taken out at the end, once every child has had the style of its position.
const UNPAINTED: &str = "$unpainted";

fn is_unpainted(value: &Value) -> bool {
    value.get(UNPAINTED).is_some()
}

/// Takes the content slots with nothing to say out of what was drawn.
pub fn painted(mut drawn: Value) -> Value {
    fn clean(value: &mut Value) {
        match value {
            Value::Array(many) => {
                many.retain(|v| !is_unpainted(v));
                many.iter_mut().for_each(clean);
            }
            Value::Object(members) => {
                members.retain(|_, v| !is_unpainted(v));
                members.values_mut().for_each(clean);
            }
            _ => {}
        }
    }
    clean(&mut drawn);
    if is_unpainted(&drawn) { Node::around(bare("Div", json!({}))).done() } else { drawn }
}

impl Drawing<'_> {
    pub fn authored(&self, node: &Value) -> Value {
        let empty = Json::new();
        let mut node = node.as_object().unwrap_or(&empty).clone();
        node.remove("note");
        let kind = node.get("type").and_then(Value::as_str).unwrap_or("Div").to_string();
        match kind.as_str() {
            "Listing" => return self.authored_listing(&node),
            "Form" if node.get("template").is_some_and(|t| !t.is_null()) => return self.authored(&templates::laid_out(node).into()),
            "FoldoutLayout" => return self.authored_foldout(node),
            "ContentSlot" => {
                let text = self.content_slot(node.get("key").and_then(Value::as_str).unwrap_or_default(), node.get("fallback").and_then(Value::as_str));
                let Some(text) = text else { return json!({UNPAINTED: true}) };
                return ENVELOPE.iter().fold(text, |out, name| out.set(name, node.get(*name).filter(|v| !v.is_null()).cloned())).done();
            }
            "MicroFrontend" => {
                let props: Json = node.iter().filter(|(k, _)| *k != "type" && *k != "id" && *k != "slot").map(|(k, v)| (k.clone(), v.clone())).collect();
                return enveloped(&node, metadata(&kind, props)).done();
            }
            "Button" => node = authored_button(&node),
            _ => {}
        }
        if let Some(special) = self.special(&kind, &node) {
            return special;
        }
        let mut props = Json::new();
        let mut children = vec![];
        let own = children_member(&kind);
        for (name, value) in &node {
            let name = name.as_str();
            if ENVELOPE.contains(&name) || OF_THE_PAGE.contains(&name) {
                continue;
            }
            if own == Some(name) || (own.is_none() && matches!(name, "content" | "children") && value.is_array()) {
                children = match value {
                    Value::Array(many) => many.iter().map(|c| self.authored(c)).collect(),
                    Value::Null => vec![],
                    one => vec![self.authored(one)],
                };
                continue;
            }
            let drawn = match value {
                Value::Array(buttons) if kind == "Form" && (name == "toolbar" || name == "buttons") => {
                    buttons.iter().map(|b| self.authored_toolbar_button(b)).collect()
                }
                _ if MAPS.contains(&name) => value.clone(),
                _ if name.ends_with("Source") => call_of(value).map_or(value.clone(), |call| for_the_client(call).into()),
                one if is_component(one) => self.authored(one),
                Value::Array(many) if !many.is_empty() && many.iter().all(is_component) => many.iter().map(|c| self.authored(c)).collect(),
                _ => value.clone(),
            };
            props.insert(name.into(), drawn);
        }
        let metadata = self.authored_metadata(&kind, &node, props, &mut children);
        let mut out = enveloped(&node, metadata).children(children);
        if kind == "VerticalLayout" && node.get("hiddenOverflow") == Some(&Value::Bool(true)) {
            let own = node.get("style").and_then(Value::as_str).unwrap_or_default().trim();
            let end = if own.is_empty() {
                ""
            } else if own.ends_with(';') {
                " "
            } else {
                "; "
            };
            out = out.style(&format!("{own}{end}overflow: hidden;"));
        }
        out.done()
    }

    fn authored_metadata(&self, kind: &str, node: &Json, mut props: Json, children: &mut [Value]) -> Json {
        let of = |name: &str| node.get(name).unwrap_or(&Value::Null);
        let unset = |props: &Json, name: &str| props.get(name).is_none_or(Value::is_null);
        let or = |props: &mut Json, name: &str, default: Value| {
            if unset(props, name) {
                props.insert(name.into(), default);
            }
        };
        match kind {
            // what each message holds is components; the box is the metadata of one
            "MessageList" => {
                if let Some(mut input) = node.get("input").and_then(Value::as_object).cloned() {
                    input.insert("type".into(), "MessageInput".into());
                    props.insert("input".into(), self.authored(&input.into())["metadata"].take());
                }
                let mut items = node.get("items").cloned().unwrap_or_else(|| json!([]));
                for item in items.as_array_mut().into_iter().flatten().filter_map(Value::as_object_mut) {
                    for name in ["content", "actions"] {
                        if let Some(Value::Array(parts)) = item.get_mut(name) {
                            parts.iter_mut().for_each(|part| *part = self.authored(part));
                        }
                    }
                }
                props.insert("items".into(), items);
                bare(kind, props)
            }
            // a block that says its time travels with a local date and time
            "PlanningBoard" => {
                for name in ["dayStart", "dayEnd"] {
                    if let Some(time) = props.get(name).and_then(Value::as_str).map(hour) {
                        props.insert(name.into(), time.into());
                    }
                }
                if props.get("slotMinutes").is_some_and(|m| m == 0) {
                    props.remove("slotMinutes");
                }
                for block in props.get_mut("blocks").and_then(Value::as_array_mut).into_iter().flatten().filter_map(Value::as_object_mut) {
                    let [start, end] = ["startTime", "endTime"].map(|name| block.remove(name).and_then(|t| t.as_str().map(hour)));
                    if end.is_some()
                        && block.get("end").is_none_or(Value::is_null)
                        && let Some(date) = block.get("start").cloned()
                    {
                        block.insert("end".into(), date);
                    }
                    for (name, time) in [("start", start), ("end", end)] {
                        if let (Some(time), Some(date)) = (time, block.get(name).and_then(Value::as_str)) {
                            let moment = format!("{date}T{time}");
                            block.insert(name.into(), moment.into());
                        }
                    }
                }
                bare(kind, props)
            }
            "FormField" => {
                for (name, default) in [("dataType", json!("string")), ("stereotype", json!("regular")), ("optionsColumns", json!(0)), ("sliderMax", json!(0))]
                {
                    or(&mut props, name, default);
                }
                let label = props.get("label").and_then(Value::as_str).map(|l| self.t(l));
                let purpose = said(of("autocomplete").as_str()).map(str::trim);
                let purpose = purpose.or((props["stereotype"] == "email" && of("readOnly") != true).then_some("email"));
                let own = [
                    ("fieldId", json!(of("id").as_str().unwrap_or_default())),
                    ("autocomplete", json!(purpose)),
                    ("label", label.map_or(of("label").clone(), Value::from)),
                    ("min", Value::Null),
                    ("max", Value::Null),
                    ("style", of("style").clone()),
                    ("cssClasses", of("cssClasses").clone()),
                    ("attributes", json!(attributes(node))),
                ];
                props.extend(own.map(|(name, value)| (name.to_string(), value)));
                metadata(kind, props)
            }
            "Text" => {
                if !unset(&props, "text") {
                    props.insert("text".into(), text_of(&props["text"]).into());
                }
                or(&mut props, "container", "div".into());
                bare(kind, props)
            }
            "Button" => {
                if of("buttonStyle") == "none" {
                    props.remove("buttonStyle");
                }
                or(&mut props, "color", "normal".into());
                bare(kind, props)
            }
            "Badge" => {
                if of("color") == "" {
                    props.remove("color");
                }
                or(&mut props, "color", "normal".into());
                bare(kind, props)
            }
            "FormLayout" => {
                for (name, default) in [("maxColumns", json!(100)), ("autoResponsive", json!(false)), ("expandColumns", json!(false))] {
                    or(&mut props, name, default);
                }
                metadata(kind, props)
            }
            "HorizontalLayout" | "VerticalLayout" => {
                if kind == "HorizontalLayout" {
                    props.entry("spacing").or_insert(true.into());
                } else {
                    props.remove("hiddenOverflow");
                }
                grown(children, of("flexGrows"));
                bare(kind, props)
            }
            "GridColumn" => column(props),
            "CarouselLayout" => {
                or(&mut props, "duration", 0.into());
                bare(kind, props)
            }
            "DropZone" => {
                or(&mut props, "parameters", json!({}));
                bare(kind, props)
            }
            "HeroSection" => {
                if of("tone") == "auto" {
                    props.remove("tone");
                }
                bare(kind, props)
            }
            "Form" => {
                if !of("templateValues").is_null() {
                    props.insert("template".into(), of("templateValues").clone());
                }
                header::expanded(&mut props);
                bare(kind, props)
            }
            "Crud" | "Popover" | "Skeleton" => metadata(kind, props),
            _ => bare(kind, props),
        }
    }

    /// In a toolbar a button is its metadata alone.
    fn authored_toolbar_button(&self, node: &Value) -> Value {
        let one = |button: &Json| -> Json {
            let mut out = authored_button(button);
            if let Some(label) = button.get("label").and_then(Value::as_str) {
                out.insert("label".into(), self.t(label).into());
            }
            let id = out.get("actionId").and_then(Value::as_str).unwrap_or_default();
            let leaves = matches!(id, "cancel" | "back" | "backToList") || id.starts_with("cancel-");
            if leaves && out.get("buttonStyle").is_none_or(blank) {
                out.insert("buttonStyle".into(), "tertiary".into());
            }
            out
        };
        match node.as_object() {
            Some(group) if node["type"] == "ButtonGroup" => button_group(group, &one).into(),
            Some(button) if node["type"] == "Button" => one(button).into(),
            _ => node.clone(),
        }
    }

    fn authored_listing(&self, node: &Json) -> Value {
        let of = |name: &str| node.get(name).unwrap_or(&Value::Null);
        let drawn = |name: &str| components(of(name)).map(|c| self.authored(c)).collect::<Vec<_>>();
        let mut props: Json = node.iter().filter(|(k, _)| !["type", "columns", "filters"].contains(&k.as_str())).map(|(k, v)| (k.clone(), v.clone())).collect();
        for name in ENVELOPE {
            props.remove(name);
        }
        for name in ["header", "footer", "preSearch", "toolbar", "groupActions"] {
            props.insert(name.into(), drawn(name).into());
        }
        let columns = list(of("columns")).iter().filter_map(Value::as_object).map(|c| {
            let mut column = c.clone();
            column.remove("type");
            let id = c.get("id").map(text_of).unwrap_or_default();
            column.insert("label".into(), c.get("label").map(text_of).filter(|l| !l.is_empty()).unwrap_or(id.clone()).into());
            column.insert("id".into(), id.into());
            Value::from(column)
        });
        props.insert("columns".into(), columns.collect());
        let filters = drawn("filters");
        if !filters.is_empty() {
            props.insert("filters".into(), filters.into_iter().map(|mut f| f["metadata"].take()).collect());
        }
        if let Some(call) = call_of(of("rowsSource")) {
            props.insert("rowsSource".into(), for_the_client(call).into());
        }
        enveloped(node, self.listing_metadata(props)).set("sizing", Some("fill")).done()
    }

    fn authored_foldout(&self, mut node: Json) -> Value {
        let overview = node.shift_remove("overview").unwrap_or_default();
        let panels = node.shift_remove("panels").unwrap_or_default();
        let badges = node.shift_remove("badges");
        let mut children = vec![];
        let mut slot = |part: &Value, name: String| {
            if is_component(part) {
                let mut drawn = self.authored(part);
                drawn["slot"] = name.into();
                children.push(drawn);
            }
        };
        slot(&overview, "overview".into());
        let mut headers = vec![];
        for (i, panel) in list(&panels).iter().enumerate() {
            slot(&panel["content"], format!("panel-{i}"));
            slot(&panel["summary"], format!("summary-{i}"));
            let auto = panel["autoOpen"] == true || (panel["autoOpen"].is_null() && panel["open"].is_null());
            headers.push(Value::from(obj(json!({
                "title": panel["title"], "subtitle": panel["subtitle"], "icon": panel["icon"], "open": panel["open"] == true,
                "width": panel["width"], "autoOpen": on(auto),
            }))));
        }
        let mut props: Json = node
            .iter()
            .filter(|(k, _)| !ENVELOPE.contains(&k.as_str()) && !["type", "content", "children"].contains(&k.as_str()))
            .map(|(k, v)| (k.clone(), v.clone()))
            .collect();
        props.entry("orientation").or_insert("vertical".into());
        props.insert("panels".into(), headers.into());
        if let Some(badges) = badges {
            props.insert("badges".into(), list(&badges).iter().filter_map(|b| said(b["text"].as_str())).collect());
        }
        enveloped(&node, bare("FoldoutLayout", props)).children(children).done()
    }

    fn authored_menu(&self, entries: &Value) -> Value {
        let one = |e: &Value| {
            let flag = |name: &str| on(e[name] == true);
            let path = if e["path"].is_null() { e["label"].as_str().map_or(Value::Null, |l| label_id(l).into()) } else { e["path"].clone() };
            let when = |kind: &str, value: Value| if e["type"] == kind { value } else { Value::Null };
            Value::from(obj(json!({
                "label": e["label"], "component": if is_component(&e["component"]) { self.authored(&e["component"]) } else { Value::Null },
                "path": path, "visible": true, "selected": flag("selected"), "disabled": flag("disabled"), "disabledOnClick": flag("disabledOnClick"),
                "className": e["className"], "itemData": e["itemData"], "route": when("RouteLink", e["route"].clone()),
                "actionId": when("MethodLink", e["methodName"].clone()), "submenus": when("Menu", self.authored_menu(&e["submenu"])),
                "separator": when("MenuSeparator", true.into()),
            })))
        };
        list(entries).iter().filter(|e| e.is_object()).map(one).collect()
    }

    /// The components whose parts travel in another place than where they are written.
    fn special(&self, kind: &str, node: &Json) -> Option<Value> {
        let of = |name: &str| node.get(name).unwrap_or(&Value::Null);
        // An empty place is still a place: the ones after it keep theirs.
        let place = |name: &str| if is_component(of(name)) { self.authored(of(name)) } else { Node::around(bare("Div", json!({}))).done() };
        let one = |name: &str| Vec::from_iter(is_component(of(name)).then(|| self.authored(of(name))));
        let all = |name: &str| components(of(name)).map(|c| self.authored(c)).collect::<Vec<_>>();
        let own = |names: &[&str]| metadata(kind, picked(node, names));
        let mut unnamed = node.clone();
        unnamed.remove("id");
        let said_or_none = |name: &str| if blank(of(name)) { Value::Null } else { of(name).clone() };
        let (metadata, node, children) = match kind {
            "Container" | "FullWidth" | "Scroller" => (own(&[]), node, vec![place("content")]),
            "SplitLayout" => (own(&["orientation", "variant", "fullWidth", "masterWidth", "masterLabel"]), node, vec![place("master"), place("detail")]),
            "MasterDetailLayout" => (own(&["orientation", "variant"]), node, [one("master"), one("detail")].concat()),
            "AccordionLayout" => (own(&["variant"]), node, all("panels")),
            "AccordionPanel" => (own(&["label", "active", "disabled"]), &unnamed, vec![place("content")]),
            "Tab" => {
                let mut props = picked(node, &["label", "active", "badge", "lazy"]);
                props.extend(["shortcut", "routeKey"].map(|n| (n.to_string(), said_or_none(n))));
                (metadata(kind, props), &unnamed, vec![place("content")])
            }
            "BoardLayout" => (own(&[]), node, all("rows")),
            "BoardLayoutRow" => (own(&[]), &unnamed, all("content")),
            "BoardLayoutItem" => (own(&["boardCols"]), &unnamed, one("content")),
            "ConfirmDialog" => {
                let mut props =
                    picked(node, &["confirmActionId", "canCancel", "cancelActionId", "header", "canReject", "rejectActionId", "rejectText", "openedCondition"]);
                props.insert("confirmText".into(), if blank(of("confirmText")) { "OK".into() } else { of("confirmText").clone() });
                props.entry("openedCondition").or_insert("true".into());
                (metadata(kind, props), node, one("content"))
            }
            // On its own, a key figure is a title and a value.
            "KPI" => (metadata("Stat", json!({"label": of("title"), "value": of("text")})), &unnamed, vec![]),
            "AvatarGroup" => {
                let avatar = |a: &Value| Value::from(obj(json!({"type": "Avatar", "name": a["name"], "abbreviation": a["abbreviation"], "image": a["image"]})));
                let avatars: Vec<_> = list(of("avatars")).iter().filter(|a| a.is_object()).map(avatar).collect();
                (metadata(kind, json!({"avatars": avatars, "maxItemsVisible": of("maxItemsVisible")})), node, vec![])
            }
            "Directory" => (metadata(kind, json!({"menu": self.authored_menu(of("menu"))})), node, vec![]),
            "ButtonGroup" => {
                let member = |b: &Json| self.authored(&b.clone().into())["metadata"].as_object().cloned().unwrap_or_default();
                let group = button_group(node, &member);
                return Some(Node::around(group).set("id", node.get("id").cloned()).done());
            }
            "Grid" => {
                let looks = [
                    "tree",
                    "expanded",
                    "size",
                    "wrapCellContent",
                    "compact",
                    "noBorder",
                    "noRowBorder",
                    "columnBorders",
                    "rowStripes",
                    "vaadinGridCellBackground",
                    "vaadinGridCellPadding",
                ];
                let mut props = picked(node, &looks);
                props.insert("content".into(), all("content").into());
                props.insert("page".into(), data_page(of("page"), Value::clone).into());
                (metadata(kind, props), node, vec![])
            }
            "VirtualList" => {
                let bare = |item: &Value| {
                    let mut drawn = self.authored(item);
                    if let Some(members) = drawn.as_object_mut() {
                        members.remove("type");
                    }
                    drawn
                };
                let page = if of("page").is_object() { of("page") } else { &json!({}) };
                (metadata(kind, json!({"page": data_page(page, bare)})), node, vec![])
            }
            "Icon" => (metadata(kind, json!({"icon": icon_key(of("icon"))})), node, vec![]),
            "Details" => {
                let part = |name: &str| one(name).pop();
                (metadata(kind, json!({"summary": part("summary"), "content": part("content"), "opened": of("opened") == true})), node, vec![])
            }
            _ => return None,
        };
        Some(enveloped(node, metadata).children(children).done())
    }
}

/// An action as the browser needs it.
pub fn action(drawing: &Drawing<'_>, node: &Value) -> Value {
    let mut out = json!({"id": node["id"], "validationRequired": node["validationRequired"] == true});
    for name in
        ["confirmationRequired", "background", "sse", "timeoutMillis", "idempotent", "href", "js", "confirmationTexts", "customEvent", "rowsSelectedRequired"]
    {
        if !node[name].is_null() {
            out[name] = node[name].clone();
        }
    }
    if let Some(label) = said(node["busyLabel"].as_str()) {
        out["busyLabel"] = drawing.t(label.trim()).into();
    }
    if let Some(title) = said(node["modalTitle"].as_str()) {
        out["modalTitle"] = drawing.t(title.trim()).into();
    }
    if node["restAction"].is_object() {
        out["restAction"] = node["restAction"].clone();
        if let Some(call) = call_of(&node["restAction"]["source"]) {
            out["restAction"]["source"] = for_the_client(call).into();
        }
    }
    if let Some(steps) = node["steps"].as_array() {
        out["commands"] = commands(steps, false).into();
    }
    out
}

/// What starts an action by itself.
pub fn trigger(node: &Value) -> Value {
    let mut out = node.clone();
    let kind = node["type"].as_str().unwrap_or_default();
    let kind =
        kind.strip_suffix("Trigger").filter(|k| ["OnLoad", "OnCustomEvent", "OnValueChange", "OnSuccess", "OnError", "AutoSave"].contains(k)).unwrap_or(kind);
    if kind == "OnCustomEvent" && blank(&node["source"]) {
        out["source"] = "SELF".into();
    }
    out["type"] = kind.into();
    out
}
