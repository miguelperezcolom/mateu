//! Components built in code, on the wire.

use super::build::{Node, metadata, obj, said};
use super::drawing::Drawing;
use crate::Component;
use crate::component::{Json, Prop};
use serde_json::{Value, json};

/// The members that hold children, by component.
fn child_members(wire_type: &str) -> &'static [&'static str] {
    match wire_type {
        "Form" | "VerticalLayout" | "HorizontalLayout" | "Div" | "ConfirmDialog" | "Container" | "FullWidth" | "Scroller" | "FormItem" | "FormSubSection"
        | "CarouselLayout" | "BoardLayoutRow" | "BoardLayoutItem" | "Tab" | "Notice" | "ResponsiveGrid" | "DashboardPanel" | "DropZone" => &["content"],
        "SplitLayout" | "MasterDetailLayout" => &["master", "detail"],
        "BoardLayout" => &["rows"],
        "TabLayout" => &["tabs"],
        "Scoreboard" => &["cards"],
        _ => &[],
    }
}

const FOOTER: &str = "width: 100%; justify-content: flex-end;";

impl Drawing<'_> {
    pub fn map_component(&self, component: &Component) -> Value {
        let wire_type = component.wire_type.as_str();
        if let Some((_, Prop::View(view))) = component.props.first() {
            return if view.meta().is_list() { self.island_of_view(&**view) } else { self.embedded(&**view) };
        }
        let mut props = Json::new();
        let mut children = vec![];
        for (name, prop) in &component.props {
            if child_members(wire_type).contains(&name.as_str()) {
                match self.map_prop(prop) {
                    Value::Array(many) => children.extend(many),
                    Value::Null => {}
                    one => children.push(one),
                }
            } else {
                props.insert(name.clone(), self.map_prop(prop));
            }
        }
        children.extend(component.children.iter().map(|c| self.map_component(c)));
        if let Some(bind) = props.remove("bind") {
            self.bind_overlay(&mut props, bind.as_str().unwrap_or_default());
        }
        let metadata = self.metadata_of(wire_type, props, &mut children);
        Node::around(metadata)
            .children(children)
            .set("id", component.id.as_deref())
            .set("style", component.style.as_deref())
            .set("cssClasses", component.css_classes.as_deref())
            .set("slot", component.slot.as_deref())
            .set("sizing", (wire_type == "Listing" || wire_type == "Crud").then_some("fill"))
            .done()
    }

    fn map_prop(&self, prop: &Prop) -> Value {
        match prop {
            Prop::Json(value) => value.clone(),
            Prop::Part(part) => self.map_component(part),
            Prop::Parts(parts) => parts.iter().map(|p| self.map_component(p)).collect(),
            Prop::Groups(groups) => {
                groups.iter().map(|g| g.iter().map(|(n, p)| (n.clone(), self.map_prop(p))).collect::<Json>().into()).collect::<Vec<Value>>().into()
            }
            Prop::View(view) if view.meta().is_list() => self.island_of_view(&**view),
            Prop::View(view) => self.embedded(&**view),
        }
    }

    /// The overlay edits a part of the page's state: Cancel gives it back as it was, Apply keeps it.
    fn bind_overlay(&self, props: &mut Json, bind: &str) {
        if bind.trim().is_empty() {
            return;
        }
        let path = bind.trim().replace('.', "-");
        props.insert("boundStatePath".into(), format!("{}{}", self.nested_path, path.trim_start_matches('-')).into());
        let button = |label: &str, id: &str, style: Option<&str>| {
            Node::around(self.button_metadata(obj(json!({"label": label, "actionId": id, "buttonStyle": style})), true)).done()
        };
        let mut content: Vec<Value> = props.remove("footer").into_iter().collect();
        content.push(button("Cancel", "bound-cancel", None));
        content.push(button("Apply", "bound-apply", Some("primary")));
        props.insert("footer".into(), Node::new("HorizontalLayout", json!({"spacing": true})).children(content).style(FOOTER).done());
    }

    fn metadata_of(&self, wire_type: &str, mut props: Json, children: &mut Vec<Value>) -> Json {
        let absent = |props: &Json, name: &str| props.get(name).is_none_or(|v| v.is_null() || v == "");
        match wire_type {
            "Button" => return self.button_metadata(props, true),
            "Form" => {
                for name in ["toolbar", "buttons"] {
                    if let Some(Value::Array(buttons)) = props.get_mut(name) {
                        buttons.iter_mut().for_each(|b| *b = self.form_button(b).into());
                    }
                }
            }
            "Listing" => return metadata("Crud", self.listing(props)),
            "FoldoutLayout" => {
                let mut slots = vec![];
                let mut slot = |part: Option<Value>, name: String| {
                    if let Some(mut part) = part {
                        part["slot"] = name.into();
                        slots.push(part);
                    }
                };
                slot(props.remove("overview"), "overview".into());
                for (i, panel) in props.get_mut("panels").and_then(Value::as_array_mut).into_iter().flatten().filter_map(Value::as_object_mut).enumerate() {
                    slot(panel.remove("content"), format!("panel-{i}"));
                    slot(panel.remove("summary"), format!("summary-{i}"));
                    panel.entry("open").or_insert(true.into());
                }
                children.splice(0..0, slots);
            }
            // the box travels as its metadata, and it says only what it has to
            "MessageList" => {
                if let Some(metadata) = props.get_mut("input").and_then(|input| input.get_mut("metadata")) {
                    let metadata = metadata.take();
                    props.insert("input".into(), metadata);
                }
            }
            "MessageInput" => props.retain(|_, v| !v.is_null() && *v != false),
            "Badge" if absent(&props, "color") => {
                props.insert("color".into(), "normal".into());
            }
            "ConfirmDialog" => {
                props.entry("openedCondition").or_insert("true".into());
                if absent(&props, "confirmText") {
                    props.insert("confirmText".into(), "OK".into());
                }
            }
            // Each optional member only when it says something; an empty `before` (a new file) does.
            "Code" => props.retain(|name, v| match name.as_str() {
                "firstLine" => v.as_i64().is_some_and(|n| n > 1),
                "notes" => v.as_array().is_some_and(|n| !n.is_empty()),
                _ => !v.is_null() && *v != Value::Bool(false),
            }),
            "Text" => {
                self.translate(&mut props, "text");
                props.entry("container").or_insert("div".into());
            }
            "ResponsiveGrid" => {
                if let Some(Value::Array(columns)) = props.remove("columns") {
                    let tracks: Vec<_> = columns.iter().filter_map(Value::as_str).collect();
                    props.insert("gridTemplateColumns".into(), said(Some(&tracks.join(" "))).into());
                }
            }
            "GridColumn" => {
                let numeric = props.get("dataType").is_some_and(|t| t == "integer" || t == "number");
                props.entry("align").or_insert(numeric.then_some("end").into());
                column_defaults(&mut props);
            }
            "ActionPanel" => {
                let inline = props.get("inline") == Some(&Value::Bool(true));
                for action in props
                    .get_mut("categories")
                    .and_then(Value::as_array_mut)
                    .into_iter()
                    .flatten()
                    .flat_map(|c| c["actions"].as_array_mut().into_iter().flatten())
                {
                    if action["count"].as_i64().is_some_and(|n| n > 0) {
                        action["populated"] = true.into();
                    }
                }
                if inline {
                    props.remove("shortcut");
                    props.entry("columns").or_insert(3.into());
                } else {
                    props.remove("columns");
                }
                let labelled = !absent(&props, "label");
                let mut out = metadata("ActionPanel", props);
                if inline && !labelled {
                    out.remove("label");
                }
                return out;
            }
            "VirtualList" => {
                let bare = |c: &Value| json!({"metadata": c["metadata"]});
                let items: Vec<_> = props.remove("items").and_then(|i| i.as_array().map(|i| i.iter().map(bare).collect())).unwrap_or_default();
                let total = props.remove("totalElements").and_then(|n| n.as_i64()).unwrap_or(items.len() as i64);
                props.insert("page".into(), json!({"totalElements": total, "content": items}));
            }
            "DropZone" => {
                props.entry("parameters").or_insert(json!({}));
            }
            _ => {}
        }
        metadata(wire_type, props)
    }

    fn translate(&self, props: &mut Json, name: &str) {
        if let Some(Value::String(text)) = props.get_mut(name) {
            *text = self.t(text);
        }
    }

    pub fn button_metadata(&self, mut props: Json, in_content: bool) -> Json {
        props.remove("type");
        if let Some(Value::Array(children)) = props.get_mut("children") {
            for child in children {
                let inner = child.get("metadata").unwrap_or(child).as_object().cloned().unwrap_or_default();
                *child = self.button_metadata(inner, in_content).into();
            }
        }
        self.translate(&mut props, "label");
        if !in_content && props.get("color").is_some_and(|c| c == "normal") {
            props.remove("color");
        }
        if in_content && props.get("actionId").and_then(Value::as_str).is_some_and(|id| !id.is_empty()) {
            props.entry("color").or_insert("normal".into());
        }
        metadata("Button", props)
    }

    fn form_button(&self, button: &Value) -> Json {
        let mut props = button["metadata"].as_object().cloned().unwrap_or_default();
        let style = super::header::implied_style(props.get("actionId").and_then(Value::as_str).unwrap_or_default());
        if let Some(style) = style {
            props.entry("buttonStyle").or_insert(style.into());
        }
        self.button_metadata(props, false)
    }

    /// A list written as data, whose parts are already drawn.
    pub fn listing_metadata(&self, props: Json) -> Json {
        metadata("Crud", self.listing(props))
    }

    fn listing(&self, mut props: Json) -> Json {
        let texts = |v: Option<&Value>| {
            v.and_then(Value::as_array).map(|l| l.iter().filter_map(Value::as_str).map(String::from).collect::<Vec<_>>()).unwrap_or_default()
        };
        self.translate(&mut props, "title");
        for name in ["toolbar", "groupActions"] {
            let buttons = props.remove(name).and_then(|b| b.as_array().cloned()).unwrap_or_default();
            let drawn = buttons.iter().map(|b| self.button_metadata(b["metadata"].as_object().cloned().unwrap_or_default(), false));
            props.insert(name.into(), drawn.map(Value::from).collect());
        }
        let columns = props.remove("columns").and_then(|c| c.as_array().cloned()).unwrap_or_default();
        let column = |c: &Value| {
            let mut column = c.as_object().cloned().unwrap_or_default();
            self.translate(&mut column, "label");
            let data_type = column.get("dataType").and_then(Value::as_str).unwrap_or("string");
            let align = match data_type {
                "integer" | "number" | "money" => Some("end"),
                _ if column.get("stereotype").is_some_and(|s| s == "money") => Some("end"),
                "bool" => Some("center"),
                _ => None,
            };
            column.entry("align").or_insert(align.into());
            column_defaults(&mut column);
            let id = column.get("id").and_then(Value::as_str).unwrap_or_default().to_string();
            Node::new("GridColumn", column).id(&id).done()
        };
        props.insert("columns".into(), columns.iter().map(column).collect());
        let kind = props.remove("listingType").unwrap_or("table".into());
        props.insert("crudlType".into(), kind);
        props.entry("searchable").or_insert(false.into());
        let declared = props.get("gridLayout").and_then(Value::as_str).unwrap_or_default().to_string();
        let offered = offered_layouts(&declared, &texts(props.get("gridLayouts")));
        let first = if declared.is_empty() || declared == "auto" { offered.as_ref().map_or("auto", |o| &o[0]) } else { &declared };
        props.insert("gridLayout".into(), first.into());
        props.insert("gridLayouts".into(), offered.clone().into());
        let is = |props: &Json, name: &str, value: &str| props.get(name).and_then(Value::as_str).is_some_and(|v| v.trim().eq_ignore_ascii_case(value));
        if is(&props, "groupDisplay", "span") {
            if texts(props.get("groupColumns")).is_empty() {
                let by = props.get("groupBy").cloned();
                props.insert("groupColumns".into(), by.into_iter().collect());
            }
        } else {
            props.remove("groupDisplay");
            props.remove("groupColumns");
        }
        if !is(&props, "summaryPosition", "bottom") {
            props.remove("summaryPosition");
        }
        props
    }
}

fn column_defaults(column: &mut Json) {
    column.entry("dataType").or_insert("string".into());
    column.entry("stereotype").or_insert("regular".into());
    let sized = column.get("width").is_some_and(|w| !w.is_null());
    column.insert("autoWidth".into(), (!sized).into());
}

/// The layouts the user can switch between; none when there is nothing to choose.
pub fn offered_layouts(declared: &str, listed: &[String]) -> Option<Vec<String>> {
    let switchable = |layout: &str| ["table", "list", "cards", "masterDetail"].contains(&layout);
    if declared == "tree" || listed.is_empty() {
        return None;
    }
    let mut out: Vec<String> = vec![];
    let first = Some(declared).filter(|d| switchable(d) && !listed.iter().any(|l| l == d));
    for layout in first.into_iter().chain(listed.iter().map(String::as_str)) {
        if switchable(layout) && !out.iter().any(|o| o == layout) {
            out.push(layout.into());
        }
    }
    (out.len() >= 2).then_some(out)
}
