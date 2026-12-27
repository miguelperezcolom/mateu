//! Which stored row each posted one is, in a list of a record that is being saved.
//!
//! A row keeps what its form does not say of it, so a wrong guess would give one row what another one hides. By an id
//! the caller has; else the ones they left as they were; else the number they were drawn with, when none is missing and
//! it contradicts nothing; else the only one left at its place, or any when they all keep the same. Whatever is still
//! unclear is refused. The four backends do it in this order.

use super::access;
use super::drawing::Drawing;
use crate::Model;
use crate::component::Json;
use crate::meta::{FieldMeta, TypeMeta};
use serde_json::Value;
use std::collections::BTreeMap;

pub struct Unclear;

type Texts = BTreeMap<String, String>;

struct Told<'a> {
    drawing: &'a Drawing<'a>,
    meta: &'static TypeMeta,
    posted: &'a [Json],
    stored: &'a [&'a dyn Model],
    /// The stored row of each posted one.
    over: Vec<Option<usize>>,
}

/// `None` for a row the user added.
pub fn tell(drawing: &Drawing, posted: &[Json], stored: &[&dyn Model], meta: &'static TypeMeta) -> Result<Vec<Option<usize>>, Unclear> {
    let mut told = Told { drawing, meta, posted, stored, over: vec![None; posted.len()] };
    if told.by_what_it_says().is_err() {
        if stored.iter().any(|row| keeps(drawing, *row)) {
            return Err(Unclear);
        }
        // Nothing is kept from this caller: a row that nothing tells is a new one.
        told.by_its_place();
    }
    Ok(told.over)
}

/// A value as one text; empty for nothing.
fn canonical(value: &Value) -> String {
    match value {
        Value::Null => String::new(),
        Value::String(text) => text.clone(),
        Value::Array(items) => format!("{:?}", items.iter().map(canonical).collect::<Vec<_>>()),
        Value::Object(members) => {
            let said: BTreeMap<_, _> =
                members.iter().filter(|(k, _)| !k.starts_with('_')).map(|(k, v)| (k, canonical(v))).filter(|(_, v)| !v.is_empty()).collect();
            format!("{said:?}")
        }
        Value::Number(n) => n.as_f64().filter(|f| f.fract() == 0.0 && f.abs() < 1e15).map_or_else(|| n.to_string(), |f| format!("{f:.0}")),
        other => other.to_string(),
    }
}

fn texts(row: &Json) -> Texts {
    row.iter().filter(|(k, _)| !k.starts_with('_')).map(|(k, v)| (k.clone(), canonical(v))).collect()
}

/// The rows that say nothing else than `known` where both say something.
fn alike(known: &Texts, rows: &[Texts]) -> Vec<usize> {
    let same = |row: &Texts| row.keys().any(|k| known.contains_key(k)) && row.iter().all(|(k, v)| known.get(k).is_none_or(|said| said == v));
    (0..rows.len()).filter(|i| same(&rows[*i])).collect()
}

fn theirs(drawing: &Drawing, owner: &TypeMeta, field: &FieldMeta) -> bool {
    access::may_read(drawing.who(), field) && access::left_open(drawing.who(), owner, field)
}

/// Whether a row has something this caller may not read or change, at any depth.
fn keeps(drawing: &Drawing, row: &dyn Model) -> bool {
    let inside = |f: &FieldMeta| {
        let value = row.field(f.id);
        let nested = value.and_then(|v| v.model()).is_some_and(|m| keeps(drawing, m));
        nested || value.and_then(|v| v.rows()).is_some_and(|rows| rows.iter().any(|r| keeps(drawing, *r)))
    };
    row.meta().fields.iter().any(|f| !theirs(drawing, row.meta(), f) || inside(f))
}

impl Told<'_> {
    fn is_free(&self, one: usize) -> bool {
        one < self.stored.len() && !self.over.contains(&Some(one))
    }

    fn free(&self) -> Vec<usize> {
        (0..self.stored.len()).filter(|i| self.is_free(*i)).collect()
    }

    /// Whether the caller can say it of a row that was there.
    fn is_own(&self, row: &dyn Model, field: &FieldMeta) -> bool {
        theirs(self.drawing, self.meta, field) && !self.drawing.shut(row, field)
    }

    /// The number each row was drawn with, and whether it is a new one.
    fn number(&self, row: usize) -> Result<(Option<usize>, bool), Unclear> {
        let number = match self.posted[row].get("_rowNumber") {
            None | Some(Value::Null) => return Ok((None, false)),
            Some(Value::Number(n)) => n.as_f64(),
            Some(Value::String(s)) if s.is_empty() => return Ok((None, false)),
            Some(Value::String(s)) => s.trim().parse::<f64>().ok().filter(|n| n.is_finite()),
            Some(_) => None,
        };
        match number {
            None => Ok((None, true)),
            Some(n) if n < 0.0 || n.fract() != 0.0 => Err(Unclear),
            Some(n) => Ok((Some(n as usize), false)),
        }
    }

    /// What a row keeps from the caller, as one text.
    fn kept_by(&self, row: &dyn Model) -> String {
        fn text(value: &dyn crate::model::AnyField) -> String {
            let all = |row: &dyn Model| row.meta().fields.iter().filter_map(|f| Some(format!("{}={}", f.id, text(row.field(f.id)?)))).collect::<Vec<_>>();
            match (value.model(), value.rows()) {
                (Some(nested), _) => format!("{:?}", all(nested)),
                (None, Some(rows)) => format!("{:?}", rows.into_iter().map(all).collect::<Vec<_>>()),
                _ => canonical(&value.to_wire()),
            }
        }
        let mut out = vec![];
        for field in &row.meta().fields {
            let Some(value) = row.field(field.id) else { continue };
            if !theirs(self.drawing, row.meta(), field) || self.drawing.shut(row, field) {
                out.push(format!("{}={}", field.id, text(value)));
                continue;
            }
            let inside = value.model().into_iter().chain(value.rows().into_iter().flatten()).map(|m| self.kept_by(m)).collect::<Vec<_>>();
            if inside.iter().any(|kept| !kept.is_empty()) {
                out.push(format!("{}:{inside:?}", field.id));
            }
        }
        if out.is_empty() { String::new() } else { format!("{out:?}") }
    }

    fn by_id(&mut self) {
        for row in 0..self.posted.len() {
            let Some(said) = self.posted[row].get("id").filter(|id| !canonical(id).is_empty()) else { continue };
            // As its field reads it: " 1" is 1 for a number.
            let mut read = (self.meta.create)();
            let wanted = read.field_mut("id").and_then(|id| id.assign(said).then(|| canonical(&id.to_wire())));
            let wanted = wanted.unwrap_or_else(|| canonical(said));
            let has = |one: &dyn Model| one.field("id").is_some_and(|id| canonical(&id.to_wire()) == wanted);
            self.over[row] = self.free().into_iter().find(|i| has(self.stored[*i]));
        }
    }

    fn by_what_it_says(&mut self) -> Result<(), Unclear> {
        if self.stored.is_empty() {
            return Ok(());
        }
        if self.meta.field("id").is_some_and(|id| theirs(self.drawing, self.meta, id)) {
            self.by_id();
            return Ok(());
        }
        let read: Vec<(Option<usize>, bool)> = (0..self.posted.len()).map(|row| self.number(row)).collect::<Result<_, _>>()?;
        let (numbers, added): (Vec<_>, Vec<_>) = read.into_iter().unzip();
        let said: Vec<usize> = numbers.iter().flatten().copied().collect();
        let mut within: Vec<usize> = said.iter().copied().filter(|n| *n < self.stored.len()).collect();
        let known = within.len();
        within.sort_unstable();
        within.dedup();
        if within.len() != known {
            return Err(Unclear);
        }
        let mut counts = known == said.len() && said.len() == self.stored.len();

        let seen: Vec<Texts> = self.stored.iter().map(|row| texts(&self.drawing.state_of(*row))).collect();
        // A locked value the request makes up does not make the row another one.
        let own = |i: usize| -> Texts {
            let row = self.stored[i];
            let is_own = |k: &String| self.meta.field(k).is_some_and(|f| self.is_own(row, f));
            seen[i].iter().filter(|(k, _)| is_own(k)).map(|(k, v)| (k.clone(), v.clone())).collect()
        };
        let asked: Vec<Texts> = (0..seen.len()).map(own).collect();
        let mut twins: Vec<(Vec<usize>, Vec<usize>)> = vec![];
        for row in (0..self.posted.len()).filter(|row| !added[*row]) {
            let posted = texts(&self.posted[row]);
            let mut same = alike(&posted, &seen);
            if same.is_empty() {
                // One with a locked value of another stored row says it is that one, changed.
                let says_another = |i: usize| {
                    seen[i].iter().any(|(k, v)| {
                        let said = posted.get(k).filter(|said| !asked[i].contains_key(k) && *said != v && !self.posted[row][k].is_null());
                        said.is_some_and(|said| seen.iter().any(|other| other.get(k) == Some(said)))
                    })
                };
                same = alike(&posted, &asked).into_iter().filter(|i| !says_another(*i)).collect();
            }
            let in_place = said.is_empty() && self.posted.len() == self.stored.len() && same.contains(&row) && self.is_free(row);
            if same.len() > 1 && in_place {
                same = vec![row];
            }
            if same.len() > 1 {
                match twins.iter_mut().find(|(ones, _)| *ones == same) {
                    Some((_, rows)) => rows.push(row),
                    None => twins.push((same.clone(), vec![row])),
                }
            }
            if let [one] = same[..]
                && self.is_free(one)
            {
                self.over[row] = Some(one);
                counts &= numbers[row] == Some(one);
            }
        }
        // The ones that look the same are all there still, and nothing says that they are others.
        for (ones, rows) in twins {
            if rows.len() != ones.len() || !ones.iter().all(|i| self.is_free(*i)) {
                continue;
            }
            let at: Vec<_> = rows.iter().map(|row| numbers[*row]).collect();
            if at.iter().all(Option::is_none) {
                rows.iter().zip(&ones).for_each(|(row, one)| self.over[*row] = Some(*one));
            } else if ones.iter().all(|i| at.contains(&Some(*i))) {
                rows.iter().zip(at).for_each(|(row, one)| self.over[*row] = one);
            }
        }
        let left: Vec<usize> = (0..self.posted.len()).filter(|row| self.over[*row].is_none() && !added[*row]).collect();
        let free = self.free();
        if left.is_empty() || free.is_empty() {
            return Ok(());
        }
        if counts {
            for row in left {
                let Some(number) = numbers[row] else { continue };
                if !self.is_free(number) {
                    return Err(Unclear);
                }
                self.over[row] = Some(number);
            }
            return Ok(());
        }
        if left == free && left.len() == 1 && added.iter().filter(|a| !**a).count() == self.stored.len() {
            self.over[left[0]] = Some(left[0]);
            return Ok(());
        }
        let mut kept: Vec<String> = free.iter().map(|i| self.kept_by(self.stored[*i])).collect();
        kept.sort();
        kept.dedup();
        // One that is not at its place may be new, and what another one hides is not for it: only its defaults are.
        let moved = free.iter().any(|i| !left.contains(i)) && !kept.contains(&self.kept_by(&*(self.meta.create)()));
        if kept.len() > 1 || moved {
            return Err(Unclear);
        }
        for row in left.iter().filter(|row| free.contains(row)) {
            self.over[*row] = Some(*row);
        }
        for row in left {
            if self.over[row].is_none() {
                self.over[row] = self.free().first().copied();
            }
        }
        Ok(())
    }

    /// Only what no form writes is kept: by those values, that came with the row; then by its number or its place, when
    /// there are as many. A list that is numbered again after one is taken out says another row's.
    fn by_its_place(&mut self) {
        let number = |told: &Self, row: usize| told.number(row).ok().and_then(|(n, _)| n);
        let is_new = |told: &Self, row: usize| told.number(row).is_ok_and(|(_, added)| added);
        let left: Vec<usize> = (0..self.posted.len()).filter(|row| self.over[*row].is_none() && !is_new(self, *row)).collect();
        for row in &left {
            let mut free = self.free();
            free.sort_by_key(|i| (Some(*i) != number(self, *row), *i));
            let says = |i: &usize| {
                let one = self.stored[*i];
                let mut kept = self.meta.fields.iter().filter(|f| !self.is_own(one, f) && self.posted[*row].contains_key(f.id)).peekable();
                let same = |f: &FieldMeta| one.field(f.id).is_some_and(|v| canonical(&v.to_wire()) == canonical(&self.posted[*row][f.id]));
                kept.peek().is_some() && kept.all(same)
            };
            self.over[*row] = free.into_iter().find(says);
        }
        if self.posted.len() < self.stored.len() {
            return;
        }
        for row in &left {
            if self.over[*row].is_none() {
                self.over[*row] = number(self, *row).filter(|n| self.is_free(*n));
            }
        }
        for row in left {
            if self.over[row].is_none() && self.posted.len() == self.stored.len() && self.is_free(row) {
                self.over[row] = Some(row);
            }
        }
    }
}
