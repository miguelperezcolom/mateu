//! A grid of cells to look at, select and edit: rates by date, allotments, a year of a stop sale.
//!
//! ```
//! use mateu::matrix::{MatrixCell, MatrixChanges, MatrixColumn, MatrixEditor, MatrixGrid, MatrixRow, MatrixSection};
//! use mateu::{Component, prelude::*};
//!
//! #[ui("/allotment")]
//! #[derive(Default)]
//! struct Allotment {}
//!
//! impl Page for Allotment {
//!     fn component(&self) -> Option<Component> {
//!         let row = MatrixRow::of("dbl", "Double room", [10, 8].map(MatrixCell::of)).editable(true).editor(MatrixEditor::integer(0, None));
//!         let grid = MatrixGrid::new("allotment")
//!             .edit_mode("batch")
//!             .columns(vec![MatrixColumn::of("2026-05-11", "Mon 11"), MatrixColumn::of("2026-05-12", "Tue 12")])
//!             .sections(vec![MatrixSection::new().rows(vec![row])]);
//!         Some(grid.into())
//!     }
//! }
//!
//! #[actions]
//! impl Allotment {
//!     #[toolbar]
//!     fn save(&self, matrix: MatrixChanges) -> Message {
//!         let changed = matrix.edits("allotment").into_iter().map(|e| format!("{}@{}={}", e.row, e.column, e.value));
//!         Message::success(changed.collect::<Vec<_>>().join(", "))
//!     }
//! }
//! ```

use crate::component::{Component, Json};
use crate::effect::{ActionError, Call, FromCall};
use crate::listing::text_of;
use crate::wire;
use serde_json::Value;
use std::collections::{BTreeMap, HashSet};
use std::ops::RangeInclusive;

pub use wire::{
    ConfirmationTextsDto as MatrixConfirmation, MatrixCellDto as MatrixCell, MatrixColumnDto as MatrixColumn, MatrixEditorDto as MatrixEditor,
    MatrixLayerDto as MatrixLayer, MatrixLegendItemDto as MatrixLegendItem, MatrixRowDto as MatrixRow, MatrixSectionDto as MatrixSection,
    MatrixSelectionActionDto as MatrixSelectionAction, MatrixToneRuleDto as MatrixToneRule,
};

impl MatrixCell {
    pub fn of(value: impl ToString) -> Self {
        Self::new().value(value.to_string())
    }
    /// A cell with a value in each layer of the grid.
    pub fn of_layers<const N: usize>(values: [(&str, &dyn ToString); N]) -> Self {
        Self::new().values(values.into_iter().map(|(layer, value)| (layer.to_string(), value.to_string())).collect::<BTreeMap<_, _>>())
    }
}

impl MatrixColumn {
    pub fn of(id: impl Into<String>, label: impl Into<String>) -> Self {
        Self::new().id(id).label(label)
    }
}

impl MatrixRow {
    pub fn of(id: impl Into<String>, label: impl Into<String>, cells: impl IntoIterator<Item = MatrixCell>) -> Self {
        Self::new().id(id).label(label).cells(cells.into_iter().collect::<Vec<_>>())
    }
}

impl MatrixLayer {
    pub fn of(id: impl Into<String>, label: impl Into<String>) -> Self {
        Self::new().id(id).label(label)
    }
}

impl MatrixEditor {
    pub fn text() -> Self {
        Self::new().r#type("text")
    }
    pub fn number() -> Self {
        Self::new().r#type("number")
    }
    pub fn integer(min: impl Into<Option<i32>>, max: impl Into<Option<i32>>) -> Self {
        Self { min: min.into().map(f64::from), max: max.into().map(f64::from), ..Self::new().r#type("integer").step(1.0) }
    }
}

impl MatrixLegendItem {
    pub fn fill(label: impl Into<String>, tone: impl Into<String>) -> Self {
        Self::new().label(label).tone(tone).kind("fill")
    }
    pub fn mark(label: impl Into<String>, tone: impl Into<String>) -> Self {
        Self::new().label(label).tone(tone).kind("mark")
    }
}

impl MatrixToneRule {
    /// `when` is an expression of the browser: `value < 0`.
    pub fn of(when: impl Into<String>, tone: impl Into<String>) -> Self {
        Self::new().when(when).tone(tone)
    }
}

impl MatrixSelectionAction {
    pub fn of(action_id: impl Into<String>, label: impl Into<String>) -> Self {
        Self::new().action_id(action_id).label(label)
    }
}

/// The grid. What its cells hold for a layer it does not declare never leaves the server: leaving a layer out is how
/// a page keeps it from who may not see it.
#[derive(Debug, Clone, PartialEq)]
pub struct MatrixGrid {
    id: String,
    metadata: wire::MatrixGridDto,
}

macro_rules! members {
    ($($(#[$doc:meta])* $member:ident: $ty:ty,)*) => {
        $($(#[$doc])* pub fn $member(mut self, value: impl Into<$ty>) -> Self {
            self.metadata.$member = Some(value.into());
            self
        })*
    };
}

impl MatrixGrid {
    pub fn new(id: impl Into<String>) -> Self {
        Self { id: id.into(), metadata: wire::MatrixGridDto::new() }
    }

    members! {
        add_column_action_id: String,
        add_column_label: String,
        attribute_columns: Vec<MatrixColumn>,
        cell_action_id: String,
        columns: Vec<MatrixColumn>,
        edit_action_id: String,
        /// `immediate`, each edit an action, or `batch`: they wait for one that reads them.
        edit_mode: String,
        layers: Vec<MatrixLayer>,
        legend: Vec<MatrixLegendItem>,
        row_filter: bool,
        row_header_label: String,
        sections: Vec<MatrixSection>,
        /// `none`, `range` or `rowRange`
        selection: String,
        selection_action_id: String,
        selection_actions: Vec<MatrixSelectionAction>,
        tone_rules: Vec<MatrixToneRule>,
        window_action_id: String,
        window_label: String,
        window_start: String,
    }

    /// A row per month and a column per day, to select days: `(2026, 5)..=(2026, 10)`. `cell` is asked for each day
    /// that exists, as `2026-05-31`.
    pub fn month_day_strip(id: impl Into<String>, months: RangeInclusive<(i32, u32)>, mut cell: impl FnMut(&str) -> MatrixCell) -> Self {
        let mut rows = vec![];
        let ((mut year, month), last) = (*months.start(), *months.end());
        let mut month = month.clamp(1, 12);
        while (year, month) <= last {
            let length = days_in(year, month);
            let cells = (1..=31).map(|day| if day > length { MatrixCell::new().disabled(true) } else { cell(&format!("{year:04}-{month:02}-{day:02}")) });
            rows.push(MatrixRow::of(format!("{year:04}-{month:02}"), format!("{} {year}", MONTHS[month as usize - 1]), cells.collect::<Vec<_>>()));
            (year, month) = if month == 12 { (year + 1, 1) } else { (year, month + 1) };
        }
        let columns = (1..=31).map(|day| MatrixColumn::of(format!("d{day}"), day.to_string())).collect::<Vec<_>>();
        Self::new(id).columns(columns).sections(vec![MatrixSection::new().id("months").rows(rows)]).selection("rowRange")
    }
}

const MONTHS: [&str; 12] = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

fn days_in(year: i32, month: u32) -> u32 {
    match month {
        2 if year % 4 == 0 && (year % 100 != 0 || year % 400 == 0) => 29,
        2 => 28,
        4 | 6 | 9 | 11 => 30,
        _ => 31,
    }
}

/// A row with a cell per column, each with the values of the declared layers only.
fn settled(mut row: MatrixRow, columns: usize, layers: &[String]) -> MatrixRow {
    let mut cells = row.cells.take().unwrap_or_default();
    cells.resize(columns, MatrixCell::new());
    for cell in &mut cells {
        cell.values = cell.values.take().map(|mut values| {
            values.retain(|layer, _| layers.contains(layer));
            values
        });
        cell.values.take_if(|values| values.is_empty());
        // For a client that knows no layers.
        if cell.value.as_deref().unwrap_or_default().is_empty() {
            cell.value = layers.first().and_then(|first| cell.values.as_ref()?.get(first).cloned());
        }
    }
    row.cells = Some(cells);
    row.children = row.children.take().map(|children| children.into_iter().map(|child| settled(child, columns, layers)).collect());
    row
}

impl From<MatrixGrid> for Component {
    fn from(MatrixGrid { id, mut metadata }: MatrixGrid) -> Self {
        let mut seen = HashSet::new();
        if let Some(layers) = &mut metadata.layers {
            layers.retain(|layer| layer.id.as_ref().is_some_and(|id| !id.trim().is_empty() && seen.insert(id.clone())));
        }
        let layers: Vec<String> = metadata.layers.iter().flatten().filter_map(|layer| layer.id.clone()).collect();
        let columns = metadata.columns.as_ref().map_or(0, Vec::len);
        for (i, section) in metadata.sections.iter_mut().flatten().enumerate() {
            section.id.get_or_insert_with(|| format!("section{i}"));
            section.rows = section.rows.take().map(|rows| rows.into_iter().map(|row| settled(row, columns, &layers)).collect());
        }
        let mut out = Component::from(metadata);
        out.id = Some(id);
        out
    }
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct MatrixEdit {
    pub row: String,
    pub column: String,
    pub value: String,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct MatrixSelected {
    pub row: String,
    pub column: String,
}

/// What the user did in the grids of the page, for an action that asks for it. It is what the browser says: the ids of
/// rows and columns are to be checked before anything is changed for them.
#[derive(Debug, Clone, Copy)]
pub struct MatrixChanges<'a>(&'a Call);

impl<'a> FromCall<'a> for MatrixChanges<'a> {
    fn from_call(call: &'a Call) -> Result<Self, ActionError> {
        Ok(Self(call))
    }
}

fn some(value: Option<&Value>) -> Option<&Value> {
    value.filter(|v| !v.is_null())
}

impl MatrixChanges<'_> {
    fn initiator(&self) -> Option<&Json> {
        self.0.parameters.get("initiatorState")?.as_object()
    }

    /// The cells edited in a grid whose edits wait for a save.
    pub fn edits(&self, grid: &str) -> Vec<MatrixEdit> {
        self.edits_at(&format!("{grid}_edits"))
    }
    pub fn layer_edits(&self, grid: &str, layer: &str) -> Vec<MatrixEdit> {
        self.edits_at(&format!("{grid}_edits_{layer}"))
    }
    fn edits_at(&self, key: &str) -> Vec<MatrixEdit> {
        let posted = some(self.0.component_state.get(key)).or_else(|| some(self.initiator()?.get(key)));
        let rows = posted.and_then(Value::as_object).into_iter().flatten();
        rows.filter_map(|(row, cells)| Some((row, cells.as_object()?)))
            .flat_map(|(row, cells)| cells.iter().map(|(column, value)| MatrixEdit { row: row.clone(), column: column.clone(), value: text_of(value) }))
            .collect()
    }

    pub fn selection(&self, grid: &str) -> Vec<MatrixSelected> {
        let key = format!("{grid}_selection");
        let posted = some(self.0.parameters.get("_selection")).or_else(|| some(self.initiator()?.get(&key))).or_else(|| some(self.0.component_state.get(&key)));
        let mut out = vec![];
        for entry in posted.and_then(Value::as_array).into_iter().flatten() {
            let (Some(row), Some(columns)) = (some(entry.get("rowId")), entry.get("columnIds").and_then(Value::as_array)) else { continue };
            out.extend(columns.iter().filter(|c| !c.is_null()).map(|c| MatrixSelected { row: text_of(row), column: text_of(c) }));
        }
        out
    }

    /// The days selected in a `MatrixGrid::month_day_strip`, as `2026-05-31`. A day that does not exist is not one.
    pub fn selected_days(&self, grid: &str) -> Vec<String> {
        let day_of = |cell: MatrixSelected| {
            let (year, month) = cell.row.split_once('-').filter(|(y, m)| y.len() == 4 && m.len() == 2)?;
            let (year, month): (u16, u32) = (year.parse().ok()?, month.parse().ok()?);
            let day: u32 = cell.column.strip_prefix('d')?.parse().ok()?;
            let exists = (1..=12).contains(&month) && (1..=days_in(year.into(), month)).contains(&day);
            exists.then(|| format!("{year:04}-{month:02}-{day:02}"))
        };
        self.selection(grid).into_iter().filter_map(day_of).collect()
    }

    /// A parameter of the selection's action that was chosen.
    pub fn parameter(&self, name: &str) -> Option<String> {
        some(self.0.parameters.get(name)).map(text_of)
    }

    /// Where the user moved the window of columns: -1, 1, or 0 when they did not.
    pub fn window_step(&self) -> i32 {
        match self.0.parameters.get("_direction").and_then(Value::as_str) {
            Some("previous") => -1,
            Some("next") => 1,
            _ => 0,
        }
    }
    pub fn window_start(&self) -> Option<String> {
        self.parameter("_windowStart")
    }
}
