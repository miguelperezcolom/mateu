//! What a list answers to a search: the rows the caller may see, filtered, sorted, paged and added up.

use super::columns::group_of;
use super::lists::Served;
use super::{Query, Sort, text_of};
use crate::Model;
use crate::component::Json;
use crate::core::access;
use crate::core::build::obj;
use crate::core::drawing::Drawing;
use crate::core::increment::Increment;
use crate::core::naming::{humanize, humanize_constant};
use crate::effect::ActionError;
use crate::meta::{FieldMeta, Kind, TypeMeta, ValueMap};
use serde_json::{Value, json};
use std::cmp::Ordering;

const MAX_PAGE_SIZE: usize = 500;

/// A number as the browser may send it, or its text.
fn number(value: &Value) -> Option<f64> {
    match value {
        Value::Number(n) => n.as_f64(),
        Value::String(s) => s.trim().parse().ok().filter(|n: &f64| n.is_finite()),
        _ => None,
    }
}

fn blank(value: Option<&Value>) -> bool {
    value.is_none_or(|v| v.is_null() || v.as_str().is_some_and(|s| s.trim().is_empty()))
}

/// The page asked for, with nothing the caller may not ask.
struct Asked {
    state: Json,
    page: usize,
    size: usize,
    sort: Vec<Sort>,
}

/// Whether a column, or a path into the row (`badge.code`), is or goes through a field the caller may not read.
fn names_what_is_hidden(drawing: &Drawing, row: &TypeMeta, path: &str) -> bool {
    let mut at = Some(row);
    for segment in path.split('.') {
        let Some(field) = at.and_then(|t| t.field(segment)) else { return false };
        if !access::may_read(drawing.who(), field) {
            return true;
        }
        at = field.nested().or_else(|| field.row());
    }
    false
}

fn asked(drawing: &Drawing, state: &Json, row: &TypeMeta, declared: Option<u32>) -> Asked {
    let hidden: Vec<_> = row.fields.iter().filter(|f| !access::may_read(drawing.who(), f)).map(|f| f.id).collect();
    let mut state = state.clone();
    state.retain(|key, _| {
        let base = key.strip_suffix("_from").or(key.strip_suffix("_to")).unwrap_or(key);
        !hidden.contains(&key.as_str()) && !hidden.contains(&base)
    });
    let page = state.get("page").and_then(number).filter(|n| *n > 0.0).map_or(0, |n| n as usize);
    let most = std::env::var("MATEU_LISTING_MAX_PAGE_SIZE").ok().and_then(|n| n.parse().ok()).filter(|n| *n > 0).unwrap_or(MAX_PAGE_SIZE);
    let size = match state.get("size").and_then(number) {
        Some(size) if size > 0.0 => (size as usize).clamp(1, most),
        Some(_) if declared.is_none() => most,
        _ => declared.unwrap_or(10) as usize,
    };
    let sort = state.get("sort").and_then(Value::as_array).into_iter().flatten().filter_map(|s| {
        let field = s.get("fieldId").or(s.get("field"))?.as_str().filter(|f| !names_what_is_hidden(drawing, row, f))?;
        Some(Sort { field: field.into(), descending: s["direction"] == "descending" })
    });
    let sort = sort.collect();
    Asked { state, page, size, sort }
}

fn compare(a: Option<&Value>, b: Option<&Value>) -> Ordering {
    let key = |v: Option<&Value>| match v {
        None | Some(Value::Null) => (0, 0.0, String::new()),
        Some(Value::Bool(b)) => (1, f64::from(u8::from(*b)), String::new()),
        Some(Value::Number(n)) => (1, n.as_f64().unwrap_or(0.0), String::new()),
        Some(v) => (2, 0.0, text_of(v).to_lowercase()),
    };
    let ((ka, na, ta), (kb, nb, tb)) = (key(a), key(b));
    ka.cmp(&kb).then(na.total_cmp(&nb)).then(ta.cmp(&tb))
}

fn in_range(value: &Value, kind: &Kind, from: Option<&Value>, to: Option<&Value>) -> bool {
    if blank(from) && blank(to) {
        return true;
    }
    if value.is_null() {
        return false;
    }
    let bound = |v: Option<&Value>| v.filter(|v| !blank(Some(v))).cloned();
    match kind {
        Kind::Date | Kind::DateTime => {
            let day = |v: &Value| text_of(v).trim().chars().take(10).collect::<String>();
            let shown = day(value);
            bound(from).is_none_or(|from| shown >= day(&from)) && bound(to).is_none_or(|to| shown <= day(&to))
        }
        Kind::Integer | Kind::Number => {
            let Some(n) = number(value) else { return false };
            let limit = |v: Option<&Value>| bound(v).and_then(|v| number(&v));
            limit(from).is_none_or(|from| n >= from) && limit(to).is_none_or(|to| n <= to)
        }
        _ => true,
    }
}

fn meets(row: &Json, field: &FieldMeta, state: &Json) -> bool {
    let value = row.get(field.id).unwrap_or(&Value::Null);
    let posted = |suffix: &str| state.get(&format!("{}{suffix}", field.id));
    if !in_range(value, &field.kind, posted("_from"), posted("_to")) {
        return false;
    }
    let Some(wanted) = state.get(field.id) else { return true };
    if let Kind::Choice(_) = field.kind {
        let wanted: Vec<String> = match wanted {
            Value::Array(many) => many.iter().map(text_of).filter(|v| !v.is_empty()).collect(),
            one => text_of(one).split(',').map(|v| v.trim().to_string()).filter(|v| !v.is_empty()).collect(),
        };
        return wanted.is_empty() || wanted.contains(&text_of(value));
    }
    if blank(Some(wanted)) {
        return true;
    }
    match field.kind {
        Kind::Text => text_of(value).to_lowercase().contains(&text_of(wanted).to_lowercase()),
        Kind::Bool => value.as_bool() == Some(wanted.as_bool().unwrap_or_else(|| text_of(wanted).eq_ignore_ascii_case("true"))),
        Kind::Integer | Kind::Number => number(wanted).is_none_or(|wanted| number(value) == Some(wanted)),
        Kind::Date | Kind::DateTime | Kind::Time => text_of(value).eq_ignore_ascii_case(&text_of(wanted)),
        _ => true,
    }
}

/// Every word of `text`, in some field.
fn says(row: &Json, text: &str) -> bool {
    let words = text.to_lowercase();
    let shown = row.values().filter(|v| !v.is_array() && !v.is_object()).map(|v| text_of(v).to_lowercase()).collect::<Vec<_>>().join(" ");
    words.split_whitespace().all(|word| shown.contains(word))
}

fn mapped(field: &FieldMeta, value: &Value) -> Option<Value> {
    let of = |map: &ValueMap, text: &str| map.mappings.iter().find(|(from, _)| from == text).map(|(_, to)| to.clone()).or(map.default.clone());
    if let Some(status) = &field.status {
        let text = (!value.is_null()).then(|| text_of(value))?;
        let tone = of(status, &text).unwrap_or_else(|| "NONE".into());
        return Some(json!({"type": tone, "message": humanize_constant(&text), "value": text}));
    }
    field.mapped_value.as_ref().and_then(|map| of(map, &text_of(value))).map(Value::from)
}

/// A row as the browser gets it.
pub fn wire_row(drawing: &Drawing, list: &dyn Model, row: &dyn Model) -> Json {
    dressed(list, row.meta(), drawing.state_of(row))
}

/// The values of a row, with the look its fields give them and the texts of its lookups.
fn dressed(list: &dyn Model, meta: &TypeMeta, mut row: Json) -> Json {
    for field in &meta.fields {
        let Some(value) = row.get(field.id).cloned() else { continue };
        if field.lookup && !blank(Some(&value)) {
            let label = |v: &Value| list.hooks().lookup_label(field.id, v);
            let label = match &value {
                Value::Array(many) => many.iter().filter_map(label).collect::<Vec<_>>().join(", "),
                one => label(one).unwrap_or_default(),
            };
            if !label.is_empty() {
                row.insert(format!("{}-label", field.id), label.into());
            }
        }
        if let Some(value) = mapped(field, &value) {
            row.insert(field.id.into(), value);
        }
    }
    row
}

/// `2026-11-02T10:30`: a moment, without the seconds when it has none.
fn group_text(field: &FieldMeta, value: Option<&Value>) -> String {
    let value = value.unwrap_or(&Value::Null);
    let text = if value.is_null() { "null".into() } else { text_of(value) };
    match text.strip_suffix(":00") {
        Some(short) if matches!(field.kind, Kind::DateTime) && text.matches(':').count() == 2 => short.into(),
        _ => text,
    }
}

fn groups(drawing: &Drawing, list: &dyn Model, meta: &TypeMeta, rows: &[Json]) -> Option<Vec<Value>> {
    let by = group_of(drawing, meta)?;
    let mut out: Vec<(String, usize)> = vec![];
    for row in rows {
        let text = group_text(by, row.get(by.id));
        match out.iter_mut().find(|(t, _)| *t == text) {
            Some((_, count)) => *count += 1,
            None => out.push((text, 1)),
        }
    }
    let hidden = |group: &str| {
        let offered = drawing.offered(list.meta(), |a| a.group_action.is_some());
        Some(offered.filter(|a| list.hooks().hides_on_group(a.id, group)).map(|a| a.id).collect::<Vec<_>>()).filter(|ids| !ids.is_empty())
    };
    let one = |(value, count): (String, usize)| obj(json!({"value": value, "count": count, "hiddenActions": hidden(&value)})).into();
    (!out.is_empty()).then(|| out.into_iter().map(one).collect())
}

/// The totals add up every row, so one the caller may not see all of is not theirs.
fn may_see_totals(drawing: &Drawing, meta: &TypeMeta) -> bool {
    let by = meta.summary.as_ref().and_then(|s| s.by.as_deref());
    meta.fields.iter().all(|f| access::may_read(drawing.who(), f) || !(f.aggregate.is_some() || Some(f.id) == by))
}

fn totals(drawing: &Drawing, meta: &TypeMeta, rows: &[Json]) -> Option<Value> {
    let declared = meta.summary.as_ref().filter(|_| may_see_totals(drawing, meta))?;
    let line = |label: Option<&str>, rows: &[&Json]| {
        let value = |field: &FieldMeta| {
            let how = field.aggregate.as_deref()?;
            let held: Vec<&Value> = rows.iter().filter_map(|r| r.get(field.id)).filter(|v| !v.is_null()).collect();
            let numbers: Vec<f64> = held.iter().filter_map(|v| v.as_f64()).collect();
            let sum: f64 = numbers.iter().sum();
            let result = match how {
                "count" => Some(held.len() as f64),
                _ if numbers.is_empty() => None,
                "sum" => Some(sum),
                "avg" => Some(sum / numbers.len() as f64),
                "min" => numbers.iter().copied().reduce(f64::min),
                "max" => numbers.iter().copied().reduce(f64::max),
                _ => None,
            };
            let data_type = match how {
                "count" => "integer",
                _ if field.money => "money",
                "sum" | "min" | "max" if matches!(field.kind, Kind::Integer) => "integer",
                _ => "number",
            };
            let label = field.label.clone().unwrap_or_else(|| humanize(field.id));
            Some(obj(json!({"label": drawing.t(&label), "value": result.map(crate::model::plain_number), "dataType": data_type})))
        };
        obj(json!({"label": label, "values": meta.fields.iter().filter_map(value).collect::<Vec<_>>()}))
    };
    let Some(by) = declared.by.as_deref().map(str::trim).filter(|b| !b.is_empty()) else {
        return Some(json!({"lines": [line(None, &rows.iter().collect::<Vec<_>>())]}));
    };
    let mut lines: Vec<(String, Vec<&Json>)> = vec![];
    for row in rows {
        let key = row.get(by).filter(|v| !v.is_null()).map_or_else(|| "null".into(), text_of);
        match lines.iter_mut().find(|(k, _)| *k == key) {
            Some((_, members)) => members.push(row),
            None => lines.push((key, vec![row])),
        }
    }
    lines.sort_by_key(|(key, _)| key.to_lowercase());
    Some(json!({"lines": lines.iter().map(|(key, members)| line(Some(key), members)).collect::<Vec<_>>()}))
}

/// One page of a list, ready to be sent.
struct Shown {
    rows: Vec<Json>,
    page: usize,
    size: usize,
    total: usize,
    summary: Option<Value>,
    groups: Option<Vec<Value>>,
}

impl Served<'_> {
    fn answer(&self, list: &dyn Model, row: &TypeMeta, shown: Shown) -> Increment {
        let Shown { rows, page, size, total, summary, groups } = shown;
        let first = page.saturating_mul(size);
        let numbered = |(i, values): (usize, Json)| {
            let mut out = dressed(list, row, values);
            out.insert("_rowNumber".into(), (first + i).into());
            Value::from(out)
        };
        let content: Vec<_> = rows.into_iter().enumerate().map(numbered).collect();
        let page = json!({"content": content, "pageSize": size, "pageNumber": page, "totalElements": total});
        let data = json!({"crud": obj(json!({"page": page, "summary": summary, "groups": groups}))});
        Increment::fragment(json!({"targetComponentId": self.ex.rq.initiator, "data": data, "action": "Replace"}))
    }

    /// The page of `rows` asked for, sorted here.
    fn paged(mut rows: Vec<Json>, asked: &Asked) -> Vec<Json> {
        for sort in asked.sort.iter().rev() {
            rows.sort_by(|a, b| {
                let order = compare(a.get(&sort.field), b.get(&sort.field));
                if sort.descending { order.reverse() } else { order }
            });
        }
        rows.into_iter().skip(asked.page.saturating_mul(asked.size)).take(asked.size).collect()
    }

    pub async fn search(&self, list: &dyn Model, state: &Json) -> Result<Increment, ActionError> {
        let facets = list.facets();
        match (facets.crud, facets.listing) {
            (Some(crud), _) => {
                let drawing = self.drawing();
                let row = crud.row();
                let mut asked = asked(&drawing, state, row, self.page_size(&crud.look()));
                let text = asked.state.get("searchText").and_then(Value::as_str).unwrap_or_default().to_string();
                if let Some(group) = group_of(&drawing, row).filter(|g| asked.sort.first().is_none_or(|s| s.field != g.id)) {
                    asked.sort.retain(|s| s.field != group.id);
                    asked.sort.insert(0, Sort { field: group.id.into(), descending: false });
                }
                let found = Self::found_in(&drawing, crud, &text, &asked).await?;
                let (total, summary) = (found.len(), totals(&drawing, row, &found));
                let rows = Self::paged(found, &asked);
                Ok(self.answer(list, row, Shown { rows, page: asked.page, size: asked.size, total, summary, groups: None }))
            }
            (None, Some(listing)) => self.search_listing(list, listing, state, self.page_size(&listing.look())).await,
            (None, None) => Ok(Increment::default()),
        }
    }

    async fn found_in(drawing: &Drawing<'_>, crud: &dyn super::AnyCrud, text: &str, asked: &Asked) -> Result<Vec<Json>, ActionError> {
        let fields: Vec<_> = crud.row().fields.iter().filter(|f| access::may_read(drawing.who(), f)).collect();
        let found = crud.fetch(text).await?.into_iter().map(|r| drawing.state_of(&*r));
        Ok(found.filter(|r| says(r, text) && fields.iter().all(|f| meets(r, f, &asked.state))).collect())
    }

    /// Every row the search of the request finds, in the order the list gives them, with the text it was for.
    pub async fn found(&self, list: &dyn Model, state: &Json, most: usize) -> Result<Option<(&'static TypeMeta, String, Vec<Json>)>, ActionError> {
        let (facets, drawing) = (list.facets(), self.drawing());
        Ok(match (facets.crud, facets.listing) {
            (Some(crud), _) => {
                let asked = asked(&drawing, state, crud.row(), None);
                let text = asked.state.get("searchText").and_then(Value::as_str).unwrap_or_default().to_string();
                let rows = Self::found_in(&drawing, crud, &text, &asked).await?;
                Some((crud.row(), text, rows))
            }
            (None, Some(listing)) => {
                let (text, filters) = self.wanted(&drawing, listing, state);
                let query = Query { text: text.clone(), filters, page: 0, size: most, sort: vec![] };
                let found = listing.search(query).await?;
                Some((listing.row(), text, found.rows.iter().map(|r| drawing.state_of(&**r)).collect()))
            }
            (None, None) => None,
        })
    }

    /// The text and the filters a listing is asked with.
    fn wanted(&self, drawing: &Drawing, listing: &dyn super::AnyListing, state: &Json) -> (String, super::erased::Record) {
        let mut filters = (listing.filters().create)();
        drawing.bind(&mut *filters, state);
        let searches = listing.searchable() || listing.hero().is_some();
        let text = state.get("searchText").and_then(Value::as_str).filter(|_| searches).unwrap_or_default();
        (text.into(), filters)
    }

    /// `list` gives the texts of the lookups: the listing itself, or the one whose history is searched.
    pub async fn search_listing(
        &self,
        list: &dyn Model,
        listing: &dyn super::AnyListing,
        state: &Json,
        declared: Option<u32>,
    ) -> Result<Increment, ActionError> {
        let drawing = self.drawing();
        let row = listing.row();
        let asked = asked(&drawing, state, row, declared);
        let (text, filters) = self.wanted(&drawing, listing, state);
        let query = Query { text, filters, page: asked.page, size: asked.size, sort: asked.sort.clone() };
        let found = listing.search(query).await?;
        let all: Vec<Json> = found.rows.iter().map(|r| drawing.state_of(&**r)).collect();
        let summary = if may_see_totals(&drawing, row) { found.summary.or_else(|| totals(&drawing, row, &all)) } else { None };
        let groups = groups(&drawing, list, row, &all);
        let (rows, size, total) = match found.total {
            Some(total) => (all, found.page_size.unwrap_or(asked.size), total),
            None => {
                let total = all.len();
                (Self::paged(all, &asked), asked.size, total)
            }
        };
        Ok(self.answer(list, row, Shown { rows, page: asked.page, size, total, summary, groups }))
    }
}

/// How many rows a list has.
pub async fn total_of(list: &dyn Model) -> Result<usize, ActionError> {
    let facets = list.facets();
    if let Some(crud) = facets.crud {
        return Ok(crud.fetch("").await?.len());
    }
    let Some(listing) = facets.listing else { return Ok(0) };
    let filters = (listing.filters().create)();
    let found = listing.search(Query { text: String::new(), filters, page: 0, size: 10, sort: vec![] }).await?;
    Ok(found.total.unwrap_or(found.rows.len()))
}
