//! The rows of a list of structs: whether they are edited in place, and the ones the user adds, moves and removes.

use super::access;
use super::drawing::Drawing;
use super::fields::{NESTED_ACTION, stereotype};
use super::increment::Increment;
use super::request::Rq;
use super::state;
use crate::component::Json;
use crate::meta::{FieldMeta, Kind, TypeMeta};
use serde_json::{Value, json};

pub const VALIDATIONS: &str = "rowValidations";
const MAX_COLUMNS: usize = 5;

/// Small rows are typed where they are; the rest are edited in a form of their own.
pub fn edited_in_place(drawing: &Drawing, field: &FieldMeta) -> bool {
    let Some(row) = field.row() else { return false };
    field.inline_editing || (field.detail_form.is_none() && field.on_row_selected.is_none() && is_small(drawing, row))
}

fn is_small(_: &Drawing, row: &TypeMeta) -> bool {
    if row.read_only || row.plain_text || row.actions.iter().any(|a| a.button.is_some() || a.toolbar.is_some()) {
        return false;
    }
    let mut to_fill_in = 0;
    for f in row.fields.iter().filter(|f| !f.always_hidden() && !crate::row_actions::is_row_action(&f.kind)) {
        let needs_a_form = f.hidden.is_some()
            || f.hidden_in_list
            || f.hidden_in_create
            || f.hidden_in_editor
            || f.details
            || f.editable_only_when_creating
            || f.generated_value
            || f.disabled.is_some()
            || f.disabled_unless.is_some()
            || f.read_only_unless.is_some()
            || f.eyes_only.is_some();
        if needs_a_form {
            return false;
        }
        if f.read_only {
            continue;
        }
        if !is_plain_input(f) {
            return false;
        }
        to_fill_in += 1;
    }
    (1..=MAX_COLUMNS).contains(&to_fill_in)
}

fn is_plain_input(field: &FieldMeta) -> bool {
    let stereotype = stereotype(field, None);
    match field.kind {
        Kind::Choice(_) => ["select", "radio", "combobox", "regular"].contains(&stereotype.as_str()),
        Kind::Text | Kind::Integer | Kind::Number | Kind::Bool | Kind::Date => ["regular", "money"].contains(&stereotype.as_str()),
        _ => false,
    }
}

fn blank(value: &Value) -> bool {
    match value {
        Value::Null | Value::Bool(false) => true,
        Value::Number(n) => n.as_f64() == Some(0.0),
        Value::String(s) => s.trim().is_empty(),
        Value::Array(items) => items.is_empty(),
        _ => false,
    }
}

/// A row the user added and wrote nothing in.
pub fn is_untouched(row: &Json) -> bool {
    let Some(Value::Object(initial)) = row.get("_initial") else { return false };
    row.iter().all(|(k, v)| k.starts_with('_') || blank(v) || initial.get(k) == Some(v))
}

const CHANGES: [&str; 5] = ["_add", "_remove", "_move-up", "_move-down", "_selected"];

/// Whether an action may be one of the buttons of `row_action`.
pub fn changes_rows(action: &str) -> bool {
    CHANGES.iter().any(|change| action.ends_with(change))
}

/// The buttons over a list whose rows are edited in place: they change what the browser holds, and nothing else.
pub fn row_action(drawing: &Drawing, page: &'static TypeMeta, rq: &Rq) -> Option<Increment> {
    let id = rq.action_id.strip_prefix(NESTED_ACTION).unwrap_or(&rq.action_id);
    let (list, change) = CHANGES.iter().find_map(|s| Some((id.strip_suffix(s)?, *s)))?;
    let mut owner = page;
    let mut found: Option<&FieldMeta> = None;
    for segment in list.split('-') {
        let field = owner.field(segment).filter(|f| drawing.visible(f))?;
        found = Some(field);
        owner = field.nested().unwrap_or(owner);
    }
    let field = found.filter(|f| edited_in_place(drawing, f) && !f.read_only && access::left_open(drawing.who(), owner, f))?;
    let row = field.row()?;
    if !crate::core::view::rows_allow(field, change) {
        let text = "The rows of this list are fixed.";
        return Some(Increment::message(json!({"variant": "error", "position": "middle", "title": "", "text": text, "duration": 5000})));
    }
    if change == "_selected" {
        return Some(Increment::default());
    }
    let Some(posted) = rq.component_state.get(list) else {
        let text = "The list did not come with the request, so nothing was changed. Reload the page and try again.";
        return Some(Increment::message(json!({"variant": "error", "position": "middle", "title": "", "text": text, "duration": 5000})));
    };
    let mut rows: Vec<Json> = posted.as_array().into_iter().flatten().filter_map(|r| r.as_object().cloned()).collect();
    for (i, row) in rows.iter_mut().enumerate() {
        row.entry("_rowNumber").or_insert(i.into());
    }
    let selected_key = format!("{list}_selected_items");
    let selected = rq.component_state.get(&selected_key).cloned().unwrap_or(json!([]));
    if change == "_add" {
        let mut added = drawing.state_of(&*(row.create)());
        let initial: Json = added.iter().filter(|(k, v)| !k.starts_with('_') && !blank(v)).map(|(k, v)| (k.clone(), v.clone())).collect();
        added.insert("_rowNumber".into(), state::random_id().into());
        added.insert("_initial".into(), initial.into());
        rows.push(added);
    } else {
        let text = |v: &Value| v.as_str().map_or_else(|| v.to_string(), String::from);
        let chosen: Vec<String> = match rq.parameters.get("_rowNumber") {
            Some(number) => vec![text(number)],
            None => selected.as_array().into_iter().flatten().filter_map(|r| r.get("_rowNumber")).map(text).collect(),
        };
        let is_chosen = |r: &Json| r.get("_rowNumber").is_some_and(|n| chosen.contains(&text(n)));
        let at = rows.iter().position(is_chosen);
        match (change, at) {
            ("_remove", _) => rows.retain(|r| !is_chosen(r)),
            ("_move-up", Some(at)) if at > 0 => rows.swap(at, at - 1),
            ("_move-down", Some(at)) if at + 1 < rows.len() => rows.swap(at, at + 1),
            _ => {}
        }
    }
    let mut state = rq.component_state.clone();
    state.insert(list.into(), rows.into_iter().map(Value::from).collect());
    state.insert(format!("{list}_rowClass"), row.name.into());
    state.insert(selected_key, if change.starts_with("_move") { selected } else { json!([]) });
    Some(Increment::fragment(json!({"targetComponentId": rq.initiator, "state": state, "action": "Replace"})))
}
