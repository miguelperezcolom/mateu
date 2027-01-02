//! The buttons a row carries in a list of a form (Java's `ColumnAction` / `ColumnActionGroup`): a field of the row's
//! struct. `ColumnAction::new("move", "Move")` runs the form's `#[action] fn r#move(&mut self, row: Clicked<Line>)`.

use crate::FieldValue;
use crate::meta::Kind;
use serde::{Deserialize, Serialize};
use serde_json::Value;

#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct ColumnAction {
    pub method_name_in_crud: Option<String>,
    pub label: String,
    pub icon: Option<String>,
    pub disabled: bool,
    pub disabled_reason: Option<String>,
    pub confirm: Option<String>,
    pub section: Option<String>,
    pub separator_before: bool,
    pub children: Vec<ColumnAction>,
    pub count: Option<i64>,
    pub populated: bool,
}

impl ColumnAction {
    pub fn new(method: impl Into<String>, label: impl Into<String>) -> Self {
        Self { method_name_in_crud: Some(crate::core::naming::action_id(&method.into())), label: label.into(), ..Self::default() }
    }
}

/// The actions of a row in a menu.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
pub struct ColumnActionGroup {
    pub actions: Vec<ColumnAction>,
}

/// Whether a field holds a row's buttons: the server's, never read from the browser.
pub(crate) fn is_row_action(kind: &Kind) -> bool {
    matches!(kind, Kind::ColumnAction | Kind::ColumnActionGroup)
}

macro_rules! row_action {
    ($ty:ty, $kind:ident) => {
        impl FieldValue for $ty {
            fn kind() -> Kind {
                Kind::$kind
            }
            fn to_wire(&self) -> Value {
                serde_json::to_value(self).unwrap_or_default()
            }
            fn from_wire(value: &Value) -> Option<Self> {
                serde_json::from_value(value.clone()).ok()
            }
            fn blank() -> Option<Self> {
                Some(Self::default())
            }
        }
    };
}
row_action!(ColumnAction, ColumnAction);
row_action!(ColumnActionGroup, ColumnActionGroup);
