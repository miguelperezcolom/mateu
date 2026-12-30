//! What the declared constraints say, for the browser (as conditions) and here (before an action runs).

use super::access;
use super::drawing::Drawing;
use super::naming::humanize;
use super::rows;
use super::state::Unread;
use crate::Model;
use crate::meta::{FieldMeta, TypeMeta};
use serde_json::{Value, json};
use std::collections::HashMap;

pub const TITLE: &str = "There are validation errors";
const OPEN_LENGTH: i64 = 2_147_483_647;
pub const REQUIRED: &str = "Cannot be empty";
pub const NOT_READ: &str = "Not a valid value";
const MAX_DEPTH: usize = 8;

fn plain(n: f64) -> String {
    crate::model::plain_number(n).to_string()
}

struct Constraint {
    condition: String,
    message: String,
}

/// The conditions a field's value has to meet, over `state`.
fn constraints(field: &FieldMeta, prefix: &str) -> Vec<Constraint> {
    let value = format!("state['{prefix}{}']", field.id);
    let mut out = vec![];
    let mut add = |condition: String, message: &Option<String>, default: String| {
        out.push(Constraint { condition, message: message.clone().filter(|m| !m.is_empty()).unwrap_or(default) });
    };
    if let Some(size) = &field.length {
        let (min, max) = (size.min.unwrap_or(0), size.max.unwrap_or(OPEN_LENGTH));
        let default = format!("Size must be between {min} and {max}");
        let sized = format!("{value} == null || {value} === '' || {value}.length === undefined || {value}.length");
        if min > 0 {
            add(format!("{sized} >= {min}"), &size.message, default.clone());
        }
        if max < OPEN_LENGTH {
            add(format!("{sized} <= {max}"), &size.message, default);
        }
    }
    let absent = format!("{value} == null || {value} === ''");
    if let Some(low) = &field.min {
        let bound = plain(low.value);
        add(format!("{absent} || {value} >= {bound}"), &low.message, format!("Must be at least {bound}"));
    }
    if let Some(high) = &field.max {
        let bound = plain(high.value);
        add(format!("{absent} || {value} <= {bound}"), &high.message, format!("Must be at most {bound}"));
    }
    if let Some(pattern) = &field.pattern {
        add(format!("{absent} || /{}/.test({value})", pattern.regexp), &pattern.message, "Invalid format".into());
    }
    if field.required {
        let condition = match &field.multilingual {
            Some(texts) => {
                let text = format!("{value}['{}']", main_language(&texts.languages).replace('\'', ""));
                format!("{value} != null && {text} != null && /\\S/.test({text})")
            }
            None => required_condition(&value),
        };
        add(condition, &None, REQUIRED.into());
    }
    out
}

/// The browser's condition for a value to be there.
pub fn required_condition(value: &str) -> String {
    format!("{value} != null && {value} !== '' && ({value}.length === undefined || {value}.length > 0)")
}

fn main_language(languages: &[String]) -> &str {
    languages.first().map_or("en", String::as_str)
}

impl Drawing<'_> {
    /// Whether the caller can change the field: what is only shown to them is not theirs to correct.
    pub fn editable(&self, owner: &TypeMeta, field: &FieldMeta) -> bool {
        !(field.read_only || field.plain_text || owner.read_only || owner.plain_text)
            && access::left_open(self.who(), owner, field)
            && access::holds(self.who().identity, field.disabled_unless.as_ref())
    }

    fn validated<'t>(&'t self, owner: &'t TypeMeta) -> impl Iterator<Item = &'t FieldMeta> {
        owner.fields.iter().filter(|f| self.visible(f) && self.editable(owner, f))
    }

    /// The validations the browser runs.
    pub fn client_validations(&self, page: &dyn Model) -> Vec<Value> {
        if let Some(own) = page.hooks().validations() {
            return own.into_iter().filter_map(|v| serde_json::to_value(v).ok()).collect();
        }
        let mut out = vec![];
        self.add_validations(page, "", 0, &mut out);
        let declared = page.meta().validation.iter();
        out.extend(declared.map(|v| json!({"condition": v.condition, "fieldId": v.field_id, "message": self.t(&v.message)})));
        out
    }

    fn add_validations(&self, page: &dyn Model, prefix: &str, depth: usize, out: &mut Vec<Value>) {
        for field in self.validated(page.meta()) {
            if field.inline && field.nested().is_some() {
                if let Some(nested) = self.nested_value(page, field)
                    && depth < MAX_DEPTH
                    && nested.hooks().validations().is_none()
                {
                    self.add_validations(&*nested, &format!("{prefix}{}-", field.id), depth + 1, out);
                }
                continue;
            }
            for Constraint { mut condition, message } in constraints(field, prefix) {
                if let Some(hidden) = field.hidden_when() {
                    condition = format!("({hidden}) || ({condition})");
                }
                out.push(json!({"condition": condition, "fieldId": format!("{prefix}{}", field.id), "message": self.t(&message)}));
            }
        }
    }

    /// What a row of a list edited in place has to meet.
    pub fn row_validations(&self, row: &TypeMeta) -> Vec<Value> {
        let cells = self.row_cells(row);
        let of = |f: &FieldMeta| {
            constraints(f, "").into_iter().map(|c| json!({"condition": c.condition, "fieldId": f.id, "message": self.t(&c.message)})).collect::<Vec<_>>()
        };
        cells.flat_map(of).collect()
    }

    fn row_cells<'t>(&'t self, row: &'t TypeMeta) -> impl Iterator<Item = &'t FieldMeta> {
        self.validated(row).filter(|f| f.hidden.is_none() && !f.hidden_in_list)
    }

    /// Everything wrong in the form, as the user reads it. `unread`: what `bind` could not read.
    pub fn violations(&self, page: &dyn Model, unread: &[Unread]) -> Vec<String> {
        let mut out = vec![];
        let mut left: HashMap<&str, bool> = unread.iter().map(|u| (u.key.as_str(), u.blank)).collect();
        self.add_violations(page, "", 0, &mut left, &mut out);
        // In a form or a row that is changed on its own: what it had would be saved as if it were what was typed.
        let still = unread.iter().filter(|u| !u.blank && left.contains_key(u.key.as_str()));
        out.extend(still.filter_map(|u| Some(format!("{}: {}", self.name_of(page.meta(), &u.key)?, self.t(NOT_READ)))));
        out
    }

    /// What the user calls the field of a key: `supplier-name`, `lines[0].quantity`.
    fn name_of(&self, owner: &TypeMeta, key: &str) -> Option<String> {
        let id = key.split(['-', '[']).next()?;
        let field = owner.field(id).filter(|f| f.hidden_when().is_none())?;
        let label = field.label.clone().unwrap_or_else(|| humanize(field.id));
        match key[id.len()..].split_at_checked(1) {
            Some(("-", rest)) => self.name_of(field.nested()?, rest),
            Some(("[", rest)) => {
                let (row, rest) = rest.split_once("].")?;
                Some(format!("{label} {} · {}", row.parse::<usize>().ok()? + 1, self.name_of(field.row()?, rest)?))
            }
            _ => Some(label),
        }
    }

    fn add_violations(&self, page: &dyn Model, prefix: &str, depth: usize, unread: &mut HashMap<&str, bool>, out: &mut Vec<String>) {
        // A page that says its own rules says them all; what could not be read is wrong whatever they are.
        let checked = page.hooks().validations().is_none();
        for field in self.validated(page.meta()).filter(|f| f.hidden_when().is_none()) {
            let id = format!("{prefix}{}", field.id);
            if field.inline && field.nested().is_some() {
                if let Some(nested) = page.field(field.id).and_then(|f| f.model())
                    && depth < MAX_DEPTH
                {
                    self.add_violations(nested, &format!("{id}-"), depth + 1, unread, out);
                }
                continue;
            }
            let label = field.label.clone().unwrap_or_else(|| humanize(field.id));
            let Some(value) = page.field(field.id) else { continue };
            if let Some(why) = why_unread(unread, &id) {
                out.push(format!("{label}: {}", self.t(why)));
                continue;
            }
            let broken = |field: &FieldMeta, value: &Value| if checked { broken(field, value) } else { vec![] };
            out.extend(broken(field, &value.to_wire()).iter().map(|m| format!("{label}: {}", self.t(m))));
            let (Some(row), Some(rows)) = (field.row(), value.rows()) else { continue };
            if !rows::edited_in_place(self, field) {
                continue;
            }
            for (i, item) in rows.iter().enumerate() {
                for cell in self.row_cells(row) {
                    let value = item.field(cell.id).map(|f| f.to_wire()).unwrap_or_default();
                    let name = cell.label.clone().unwrap_or_else(|| humanize(cell.id));
                    let wrong = why_unread(unread, &format!("{id}[{i}].{}", cell.id)).map_or_else(|| broken(cell, &value), |why| vec![why.into()]);
                    out.extend(wrong.iter().map(|m| format!("{label} {} · {name}: {}", i + 1, self.t(m))));
                }
            }
        }
    }
}

pub fn is_blank(value: &Value) -> bool {
    match value {
        Value::Null => true,
        Value::String(s) => s.trim().is_empty(),
        Value::Array(items) => items.is_empty(),
        Value::Object(members) => members.is_empty(),
        _ => false,
    }
}

/// The messages of the constraints `value` does not meet.
fn broken(field: &FieldMeta, value: &Value) -> Vec<String> {
    let or = |message: &Option<String>, default: String| message.clone().filter(|m| !m.is_empty()).unwrap_or(default);
    if let Some(texts) = &field.multilingual {
        let main = value.get(main_language(&texts.languages)).unwrap_or(&Value::Null);
        return if field.required && is_blank(main) { vec![REQUIRED.into()] } else { vec![] };
    }
    if is_blank(value) {
        return if field.required { vec![REQUIRED.into()] } else { vec![] };
    }
    let mut out = vec![];
    if let Some(size) = &field.length {
        let length = value.as_str().map(|s| s.encode_utf16().count()).or(value.as_array().map(Vec::len)).map(|n| n as i64);
        let (min, max) = (size.min.unwrap_or(0), size.max.unwrap_or(OPEN_LENGTH));
        if length.is_some_and(|n| n < min || n > max) {
            out.push(or(&size.message, format!("Size must be between {min} and {max}")));
        }
    }
    if let (Some(low), Some(n)) = (&field.min, value.as_f64())
        && n < low.value
    {
        out.push(or(&low.message, format!("Must be at least {}", plain(low.value))));
    }
    if let (Some(high), Some(n)) = (&field.max, value.as_f64())
        && n > high.value
    {
        out.push(or(&high.message, format!("Must be at most {}", plain(high.value))));
    }
    if let (Some(pattern), Some(text)) = (&field.pattern, value.as_str())
        && !regex_lite::Regex::new(&pattern.regexp).is_ok_and(|r| r.is_match(text))
    {
        out.push(or(&pattern.message, "Invalid format".into()));
    }
    out
}

/// A pattern the server cannot read would refuse every value: said when the application starts.
pub fn unreadable_pattern(page: &TypeMeta) -> Option<String> {
    page.fields.iter().find_map(|f| {
        let pattern = &f.pattern.as_ref()?.regexp;
        let error = regex_lite::Regex::new(pattern).err()?;
        Some(format!("{}.{}: the server cannot read the pattern {pattern}: {error}. Check that in the action or in `save`, with a UserError", page.name, f.id))
    })
}

pub fn described(broken: &[String]) -> String {
    broken.iter().map(|b| format!("• {b}")).collect::<Vec<_>>().join("\n")
}

fn why_unread(unread: &mut HashMap<&str, bool>, key: &str) -> Option<&'static str> {
    unread.remove(key).map(|blank| if blank { REQUIRED } else { NOT_READ })
}
