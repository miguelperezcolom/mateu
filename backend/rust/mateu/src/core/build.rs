//! Pieces of the wire: metadata with its defaults, components around it.

use crate::component::Json;
use serde_json::{Value, json};
use std::sync::atomic::{AtomicU64, Ordering};

/// The members a metadata type is sent with even when nobody set them.
fn defaults(wire_type: &str) -> Value {
    match wire_type {
        "App" => json!({"layout": "SINGLE_SLOT", "menu": []}),
        "Card" => json!({"variants": ["outlined"]}),
        "CustomField" => json!({"colspan": 1}),
        "HorizontalLayout" => json!({"spacing": true}),
        "FormLayout" => json!({"maxColumns": 2, "autoResponsive": true, "expandColumns": true}),
        "FormField" => json!({"stereotype": "regular", "colspan": 1, "optionsColumns": 1, "sliderMax": 100}),
        "Crud" => json!({
            "searchable": true, "crudlType": "table", "gridLayout": "auto", "pageSize": 10, "searchOnEnter": true,
            "autoFocusOnSearchText": true, "filtersLayout": "auto",
        }),
        "ProgressBar" => json!({"max": 1}),
        "DashboardPanel" => json!({"colSpan": 1, "rowSpan": 1}),
        "FoldoutLayout" => json!({"orientation": "vertical"}),
        "ContentLayout" => json!({"asidePosition": "end"}),
        "Skeleton" => json!({"variant": "text"}),
        "Calendar" => json!({"view": "month"}),
        "ActionPanel" => json!({"label": "I want to…", "maxPerCategory": 10}),
        "RecordMerge" => json!({"mergeLabel": "Merge"}),
        "Popover" => json!({"trigger": "click"}),
        "Drawer" => json!({"position": "end"}),
        "Dialog" => json!({"closeButtonOnHeader": true}),
        "Badge" => json!({"pill": true}),
        _ => json!({}),
    }
}

/// An object with no nulls: on the wire they say nothing.
pub(crate) fn obj(value: Value) -> Json {
    match value {
        Value::Object(mut members) => {
            members.retain(|_, v| !v.is_null());
            members
        }
        _ => Json::new(),
    }
}

/// `text` when it says something.
pub(crate) fn said(text: Option<&str>) -> Option<&str> {
    text.filter(|t| !t.trim().is_empty())
}

/// `true` or nothing: a flag that is off is not sent.
pub(crate) fn on(flag: bool) -> Option<bool> {
    flag.then_some(true)
}

pub(crate) fn metadata(wire_type: &str, props: impl Into<Value>) -> Json {
    let mut out = Json::new();
    out.insert("type".into(), wire_type.into());
    out.extend(obj(defaults(wire_type)));
    out.extend(obj(props.into()));
    out
}

/// A client-side component being put together.
#[derive(Debug, Clone)]
pub(crate) struct Node(Json);

impl Node {
    pub fn new(wire_type: &str, props: impl Into<Value>) -> Self {
        Self::around(metadata(wire_type, props))
    }
    pub fn around(metadata: Json) -> Self {
        let mut out = Json::new();
        out.insert("type".into(), "ClientSide".into());
        out.insert("metadata".into(), metadata.into());
        out.insert("children".into(), json!([]));
        Self(out)
    }
    pub fn set(mut self, name: &str, value: Option<impl Into<Value>>) -> Self {
        if let Some(value) = value {
            self.0.insert(name.into(), value.into());
        }
        self
    }
    pub fn id(self, id: &str) -> Self {
        self.set("id", Some(id))
    }
    pub fn style(self, style: &str) -> Self {
        self.set("style", Some(style))
    }
    pub fn css(self, classes: &str) -> Self {
        self.set("cssClasses", Some(classes))
    }
    pub fn children(self, children: Vec<Value>) -> Self {
        self.set("children", Some(children))
    }
    pub fn done(self) -> Value {
        self.0.into()
    }
}

pub(crate) fn vertical(children: Vec<Value>) -> Value {
    Node::new("VerticalLayout", json!({})).children(children).style("width: 100%;").done()
}

/// The metadata of a component that is already on the wire.
pub(crate) fn meta_mut(component: &mut Value) -> Option<&mut Json> {
    component.get_mut("metadata")?.as_object_mut()
}

/// Unique in the process: a page may hold several components with no id of their own.
pub(crate) fn new_id() -> String {
    static NEXT: AtomicU64 = AtomicU64::new(1);
    format!("fe{:x}", NEXT.fetch_add(1, Ordering::Relaxed))
}
