//! A page's state: what is sent of it, and how it is read back.
//!
//! The browser holds the state between two requests. What the caller may not change comes back in a seal, and its
//! posted value is not looked at; what they may not see is neither sent nor read.

use super::access;
use super::drawing::{Drawing, RecordMode};
use super::fields::stereotype;
use super::rows;
use super::same_rows;
use super::validation::is_blank;
use crate::Model;
use crate::component::Json;
use crate::effect::UserError;
use crate::meta::{FieldMeta, TypeMeta};
use crate::row_actions::is_row_action;
use serde_json::{Value, json};
use std::collections::HashSet;

pub const SEAL: &str = "_pageSeal";
const MAX_DEPTH: usize = 16;

/// What came of reading a state.
#[derive(Default)]
struct Reading {
    unread: Vec<Unread>,
    /// The page has what is stored: each row of a list is laid over its own.
    stored: bool,
    /// A list whose rows nobody can tell.
    unclear: Option<String>,
}

/// A posted value the field could not take: the page keeps the one it starts with.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Unread {
    /// `lines[0].quantity` for a row.
    pub key: String,
    pub blank: bool,
}

pub fn random_id() -> String {
    let mut bytes = [0u8; 16];
    if getrandom::fill(&mut bytes).is_err() {
        return super::build::new_id();
    }
    bytes.iter().map(|b| format!("{b:02x}")).collect()
}

/// A nested form's part of the state: its own object, and the values under `supplier-`.
pub fn nested_state(state: &Json, id: &str) -> Option<Json> {
    let mut out = state.get(id).and_then(Value::as_object).cloned().unwrap_or_default();
    let mut any = state.contains_key(id);
    let prefix = format!("{id}-");
    for (key, value) in state {
        if let Some(rest) = key.strip_prefix(&prefix) {
            out.insert(rest.into(), value.clone());
            any = true;
        }
    }
    any.then_some(out)
}

/// The values of nested forms, also under their own keys: `supplier-name`.
pub fn flattened(state: &Json, page: &TypeMeta) -> Json {
    fn texts(page: Option<&TypeMeta>, key: &str) -> bool {
        page.and_then(|p| p.field(key)).is_some_and(|f| f.multilingual.is_some())
    }
    // A form inside has short keys of its own as well, for the tab that shows it alone. They are made of what it holds,
    // not of what was already written flat: that would double the answer at each level.
    fn under(prefix: &str, inner: &Json, page: Option<&TypeMeta>, depth: usize, out: &mut Json) {
        for (key, value) in inner.iter().filter(|(_, v)| !v.is_null()) {
            let name = format!("{prefix}{key}");
            if depth > 0 {
                out.insert(name.clone(), clean(value));
            }
            if let Value::Object(inner) = value
                && !texts(page, key)
                && depth < MAX_DEPTH
            {
                under(&format!("{name}-"), inner, page.and_then(|p| p.field(key)).and_then(FieldMeta::nested), depth + 1, out);
            }
        }
    }
    fn clean(value: &Value) -> Value {
        match value {
            Value::Object(inner) => inner.iter().filter(|(_, v)| !v.is_null()).map(|(k, v)| (k.clone(), clean(v))).collect::<Json>().into(),
            value => value.clone(),
        }
    }
    fn form(inner: &Json, page: Option<&TypeMeta>, depth: usize) -> Json {
        let mut out = Json::new();
        for (key, value) in inner.iter().filter(|(_, v)| depth == 0 || !v.is_null()) {
            let nested = page.and_then(|p| p.field(key)).and_then(FieldMeta::nested);
            let value = match value {
                Value::Object(inner) if nested.is_some() && depth < MAX_DEPTH => form(inner, nested, depth + 1).into(),
                Value::Object(_) if !texts(page, key) => clean(value),
                value => value.clone(),
            };
            out.insert(key.clone(), value);
        }
        under("", inner, page, 0, &mut out);
        out
    }
    form(state, Some(page), 0)
}

fn has_row_actions(row: &TypeMeta) -> bool {
    row.fields.iter().any(|f| is_row_action(&f.kind))
}

fn locked_columns(drawing: &Drawing, row: &dyn Model) -> bool {
    row.meta().fields.iter().any(|f| drawing.shut(row, f) && access::may_read(drawing.who(), f))
}

impl Drawing<'_> {
    /// Whether the caller cannot change the field here and now.
    pub fn shut(&self, page: &dyn Model, field: &FieldMeta) -> bool {
        !self.may_write(page.meta(), field) || self.read_only(page, field, false) || locked_by_its_page(page, field)
    }

    /// What the caller may see of a page's fields.
    pub fn state_of(&self, page: &dyn Model) -> Json {
        self.state_at(page, 0)
    }

    fn state_at(&self, page: &dyn Model, depth: usize) -> Json {
        let mut out = Json::new();
        for field in page.meta().fields.iter().filter(|f| access::may_read(self.who(), f) && !f.has_no_value()) {
            let Some(value) = page.field(field.id) else { continue };
            let wire = if field.row().is_some() {
                let rows = value.rows().unwrap_or_default();
                let numbered = rows.first().is_some_and(|r| has_row_actions(r.meta()) || !self.shut(page, field) && locked_columns(self, *r));
                let row = |(i, r): (usize, &&dyn Model)| {
                    let mut row = self.state_at(*r, depth + 1);
                    if numbered {
                        row.insert("_rowNumber".into(), i.into());
                    }
                    Value::from(row)
                };
                rows.iter().enumerate().map(row).collect()
            } else if field.nested().is_some() {
                match value.model() {
                    Some(nested) if depth < MAX_DEPTH => self.state_at(nested, depth + 1).into(),
                    _ => continue,
                }
            } else {
                value.to_wire()
            };
            if field.multilingual.is_some() && wire.as_object().is_none_or(Json::is_empty) {
                continue;
            }
            out.insert(field.id.into(), wire);
        }
        out
    }

    /// The values of the fields the caller cannot change, by their key in the state.
    fn locked_values(&self, page: &dyn Model, prefix: &str, shut: bool, depth: usize, out: &mut Json) {
        for field in page.meta().fields.iter().filter(|f| access::may_read(self.who(), f) && !f.has_no_value()) {
            let Some(value) = page.field(field.id) else { continue };
            let key = format!("{prefix}{}", field.id);
            let shut = shut || self.shut(page, field);
            if field.nested().is_some() {
                if let Some(nested) = value.model()
                    && depth < MAX_DEPTH
                {
                    self.locked_values(nested, &format!("{key}-"), shut, depth + 1, out);
                }
            } else if let Some(rows) = value.rows().filter(|_| field.row().is_some()) {
                let rows: Vec<Json> = rows
                    .iter()
                    .map(|r| {
                        let mut row = Json::new();
                        self.locked_values(*r, "", shut, depth + 1, &mut row);
                        row
                    })
                    .collect();
                if shut || rows.iter().any(|r| !r.is_empty()) {
                    out.insert(key, rows.into_iter().map(Value::from).collect());
                }
            } else if shut {
                out.insert(key, value.to_wire());
            }
        }
    }

    fn about<'t>(&'t self, page: &'t TypeMeta, address: &'t str) -> [&'t str; 4] {
        ["page", page.name, self.who().identity.map_or("", |w| &w.name), address]
    }

    /// The seal of the values the caller cannot change; none when there are none.
    pub fn sealed(&self, page: &dyn Model) -> Option<String> {
        let mut values = Json::new();
        self.locked_values(page, "", false, 0, &mut values);
        (!values.is_empty()).then(|| self.mateu.sealer().seal(&self.about(page.meta(), &self.address(page.meta())), &values))
    }

    /// The record the route names: a seal of one is no good for another.
    fn address(&self, page: &TypeMeta) -> String {
        if let Some(record) = &self.record {
            return record.clone();
        }
        if !self.scope.is_empty() {
            return Value::from(self.scope.clone()).to_string();
        }
        match self.mateu.registry().at(&self.route) {
            Some((at, parameters)) if at.is(page) && !parameters.is_empty() => Value::from(parameters).to_string(),
            _ => String::new(),
        }
    }

    /// Fills a new page with the state the browser posted. Answers what could not be read.
    pub fn bind(&self, page: &mut dyn Model, state: &Json) -> Vec<Unread> {
        let sealed = state.get(SEAL).and_then(Value::as_str);
        let address = self.address(page.meta());
        let sealed = sealed.and_then(|s| self.mateu.sealer().open(&self.about(page.meta(), &address), s)).unwrap_or_default();
        let mut read = Reading::default();
        self.bind_at(page, state, &sealed, "", false, 0, &mut read);
        read.unread
    }

    /// Lays what the browser posted over a record the store gave. What the caller cannot change, or does not see, stays as
    /// the store has it, in the rows of its lists too. `fresh`: a record that is not stored yet, whose values are the
    /// ones its form was drawn with.
    pub fn bind_record(&self, record: &mut dyn Model, state: &Json, fresh: bool) -> Result<Vec<Unread>, UserError> {
        let mut kept = Json::new();
        self.locked_values(record, "", false, 0, &mut kept);
        if fresh {
            let address = self.address(record.meta());
            let seal = state.get(SEAL).and_then(Value::as_str);
            kept.extend(seal.and_then(|s| self.mateu.sealer().open(&self.about(record.meta(), &address), s)).unwrap_or_default());
        }
        let mut read = Reading { stored: !fresh, ..Reading::default() };
        self.bind_at(record, state, &kept, "", false, 0, &mut read);
        match read.unclear {
            None => Ok(read.unread),
            Some(list) => Err(UserError::new(format!("The rows of {list} can't be told apart. Reload the page and change them one at a time."))),
        }
    }

    #[allow(clippy::too_many_arguments)]
    fn bind_at(&self, page: &mut dyn Model, state: &Json, sealed: &Json, prefix: &str, shut: bool, depth: usize, read: &mut Reading) {
        let meta = page.meta();
        let mut written: Vec<&FieldMeta> = vec![];
        for field in meta.fields.iter().filter(|f| access::may_read(self.who(), f) && !f.has_no_value() && !is_row_action(&f.kind)) {
            let key = format!("{prefix}{}", field.id);
            let shut = shut || !self.may_write(meta, field);
            if let Some(nested) = field.nested() {
                let posted = nested_state(state, field.id).unwrap_or_default();
                let under = format!("{key}-");
                let has_seal = sealed.keys().any(|k| k.starts_with(&under));
                if depth >= MAX_DEPTH || (posted.is_empty() || shut) && !has_seal {
                    if !shut && state.get(field.id) == Some(&Value::Null) {
                        self.assign(page, field, &Value::Null);
                    }
                    continue;
                }
                let absent = page.field(field.id).is_some_and(|f| f.model().is_none());
                if absent && !has_seal && says_nothing(&posted, &self.state_of(&*(nested.create)())) {
                    continue;
                }
                if let Some(nested) = page.field_mut(field.id).and_then(|f| f.model_mut()) {
                    self.bind_at(nested, &posted, sealed, &under, shut, depth + 1, read);
                }
            } else if field.row().is_some() {
                self.bind_rows(page, field, state, sealed.get(&key), &key, shut, depth, read);
            } else if let Some(value) = sealed.get(&key).filter(|_| shut || !self.is_unlocked_by_its_page(page, field)) {
                self.assign(page, field, value);
            } else if let Some(value) = state.get(field.id).filter(|_| !shut) {
                if self.assign(page, field, value) {
                    written.push(field);
                } else {
                    read.unread.push(Unread { key, blank: is_blank(value) });
                }
            }
        }
        // The page itself can say that a field is locked, once it knows its other values.
        // One that is locked takes back its value, and with it others can be locked too.
        let fresh = (meta.create)();
        loop {
            let (closed, open): (Vec<_>, Vec<_>) = written.into_iter().partition(|f| page.hooks().is_read_only(f.id) || locked_by_its_page(page, f));
            if closed.is_empty() {
                break;
            }
            for field in closed {
                let kept = sealed.get(&format!("{prefix}{}", field.id)).cloned();
                if let Some(value) = kept.or_else(|| fresh.field(field.id).map(|v| v.to_wire())) {
                    self.assign(page, field, &value);
                }
            }
            written = open;
        }
    }

    fn may_write(&self, owner: &TypeMeta, field: &FieldMeta) -> bool {
        self.editable(owner, field)
            && !field.generated_value
            && field.disabled.as_deref() != Some("")
            && !field.always_hidden()
            && !is_in_a_shown_section(owner, field)
            && !(field.editable_only_when_creating && self.mode != Some(RecordMode::New))
            && !is_only_shown(&stereotype(field, Some(owner)))
    }

    /// Whether only what the page itself says locks the field: it says it again of what the browser sends.
    fn is_unlocked_by_its_page(&self, page: &dyn Model, field: &FieldMeta) -> bool {
        self.mode.is_none() && self.may_write(page.meta(), field)
    }

    fn assign(&self, page: &mut dyn Model, field: &FieldMeta, value: &Value) -> bool {
        page.field_mut(field.id).is_some_and(|slot| slot.assign(value))
    }

    #[allow(clippy::too_many_arguments)]
    fn bind_rows(
        &self,
        page: &mut dyn Model,
        field: &FieldMeta,
        state: &Json,
        sealed: Option<&Value>,
        key: &str,
        shut: bool,
        depth: usize,
        read: &mut Reading,
    ) {
        let sealed = sealed.and_then(Value::as_array);
        let in_place = rows::edited_in_place(self, field);
        let Some(row_type) = field.row() else { return };
        let kept_at = |i: usize| sealed.and_then(|s| s.get(i)).and_then(Value::as_object);
        let (posted, over, kept): (Vec<Json>, Vec<Option<usize>>, Vec<Option<&Json>>) = if shut {
            let count = sealed.map_or(0, Vec::len);
            if sealed.is_none() || read.stored {
                return;
            }
            (vec![Json::new(); count], vec![None; count], (0..count).map(kept_at).collect())
        } else {
            let Some(posted) = state.get(field.id).and_then(Value::as_array) else { return };
            if posted.iter().any(|row| !row.is_object() && !row.is_null()) {
                read.unread.push(Unread { key: key.into(), blank: false });
                return;
            }
            let posted = posted.iter().filter_map(Value::as_object).filter(|r| !(in_place && rows::is_untouched(r)));
            let posted: Vec<Json> = posted.cloned().collect();
            if read.stored {
                let stored = page.field(field.id).and_then(|f| f.rows()).unwrap_or_default();
                let Ok(over) = same_rows::tell(self, &posted, &stored, row_type) else {
                    read.unclear.get_or_insert_with(|| self.label(Some(page), field));
                    return;
                };
                let kept = over.iter().map(|one| one.and_then(kept_at)).collect();
                (posted, over, kept)
            } else {
                let mut taken = HashSet::new();
                let mut drawn = |row: &Json| {
                    let number = row.get("_rowNumber")?.as_u64()? as usize;
                    let kept = kept_at(number)?;
                    taken.insert(number).then_some(kept)
                };
                let kept = posted.iter().map(&mut drawn).collect();
                let over = vec![None; posted.len()];
                (posted, over, kept)
            }
        };
        // A row's buttons are the server's: a row keeps those of the one it was drawn from.
        let buttons: Vec<Vec<(&'static str, Value)>> = page
            .field(field.id)
            .and_then(|f| f.rows())
            .unwrap_or_default()
            .iter()
            .map(|r| r.meta().fields.iter().filter(|f| is_row_action(&f.kind)).filter_map(|f| Some((f.id, r.field(f.id)?.to_wire()))).collect())
            .collect();
        let empty = Json::new();
        if let Some(rows) = page.field_mut(field.id) {
            rows.set_rows(&over, &mut |i, row| {
                let mut inside = Reading { stored: read.stored, ..Reading::default() };
                self.bind_at(row, &posted[i], kept[i].unwrap_or(&empty), "", shut, depth + 1, &mut inside);
                let drawn = posted[i].get("_rowNumber").and_then(Value::as_u64).map_or(i, |n| n as usize);
                for (id, value) in buttons.get(drawn).into_iter().flatten() {
                    if let Some(field) = row.field_mut(id) {
                        field.assign(value);
                    }
                }
                read.unread.extend(inside.unread.into_iter().map(|u| Unread { key: format!("{key}[{i}].{}", u.key), ..u }));
                read.unclear = read.unclear.take().or(inside.unclear);
            });
        }
    }

    /// The state as the page has it: for the conditions the server checks, where what the caller cannot change must
    /// not be what they say it is.
    pub fn checked_state(&self, page: &dyn Model, posted: &Json) -> Json {
        let mut out = posted.clone();
        self.check(page, &mut out, false, 0);
        out
    }

    /// What a call made for a page is asked with: what the request says of what is not the page's, and what the page has.
    pub fn asked_with(&self, page: &dyn Model, mut said: Json) -> Json {
        fn values(page: &dyn Model, depth: usize) -> Json {
            let mut out = Json::new();
            for field in page.meta().fields.iter().filter(|f| !f.has_no_value() && f.row().is_none()) {
                let Some(value) = page.field(field.id) else { continue };
                let wire = match value.model() {
                    Some(nested) if depth < MAX_DEPTH => values(nested, depth + 1).into(),
                    Some(_) => continue,
                    None => value.to_wire(),
                };
                out.insert(field.id.into(), wire);
            }
            out
        }
        said.retain(|key, _| page.meta().field(key.split(['-', '.']).next().unwrap_or_default()).is_none_or(|f| f.row().is_some()));
        said.extend(values(page, 0));
        said
    }

    fn check(&self, page: &dyn Model, state: &mut Json, shut: bool, depth: usize) {
        for field in page.meta().fields.iter().filter(|f| depth < MAX_DEPTH && (field_is_plain(f) || f.nested().is_some())) {
            let Some(value) = page.field(field.id) else { continue };
            let shut = shut || !access::may_read(self.who(), field) || self.shut(page, field);
            if field.nested().is_none() {
                if shut {
                    state.insert(field.id.into(), value.to_wire());
                }
                continue;
            }
            let Some(nested) = value.model() else { continue };
            // A form inside says its values twice: in its object, and each under its own key.
            let mut inside = nested_state(state, field.id).unwrap_or_default();
            self.check(nested, &mut inside, shut, depth + 1);
            state.extend(inside.iter().map(|(k, v)| (format!("{}-{k}", field.id), v.clone())));
            state.insert(field.id.into(), inside.into());
        }
    }
}

/// A section drawn dense, or as a list of properties, has no inputs. It goes from the field that opens it to the next.
fn is_in_a_shown_section(owner: &TypeMeta, field: &FieldMeta) -> bool {
    let upto = owner.fields.iter().position(|f| f.id == field.id).map_or(0, |at| at + 1);
    let section = owner.fields[..upto].iter().rev().find_map(|f| f.section.as_ref());
    section.is_some_and(|s| s.dense || s.property_list)
}

fn locked_by_its_page(page: &dyn Model, field: &FieldMeta) -> bool {
    let hooks = page.hooks();
    hooks.is_disabled(field.id) || hooks.is_hidden(field.id) || hooks.stereotype_of(field.id).is_some_and(|s| is_only_shown(&s))
}

/// A look with nothing to write in.
fn is_only_shown(stereotype: &str) -> bool {
    ["plainText", "text", "notice", "badge", "bulletedList"].contains(&stereotype)
}

fn field_is_plain(field: &FieldMeta) -> bool {
    field.nested().is_none() && field.row().is_none() && !field.has_no_value()
}

/// Whether it is what an empty form posts: then the value that is not there still is not.
fn says_nothing(posted: &Json, fresh: &Json) -> bool {
    let nothing = |v: &Value| matches!(v, Value::Null | Value::Bool(false)) || *v == json!("") || *v == json!(0);
    posted.iter().filter(|(k, _)| !k.starts_with('_')).all(|(k, v)| nothing(v) || fresh.get(k) == Some(v))
}
