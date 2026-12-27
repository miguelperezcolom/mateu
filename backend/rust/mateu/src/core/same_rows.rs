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
use std::collections::{BTreeMap, HashMap, HashSet};
use std::rc::Rc;

pub struct Unclear;

type Texts = BTreeMap<String, String>;

struct Told<'a> {
    drawing: &'a Drawing<'a>,
    meta: &'static TypeMeta,
    posted: &'a [Json],
    stored: &'a [&'a dyn Model],
    /// The stored row of each posted one.
    over: Vec<Option<usize>>,
    /// The stored ones that are of a posted one already.
    taken: Vec<bool>,
}

/// How much looking for one save is worth: what a form drew takes far less.
const MAX_STEPS: usize = 50_000_000;
/// The forms of a list say the same fields of each row.
const MAX_SHAPES: usize = 64;

/// Rows by the values of some fields.
type Table = HashMap<Vec<String>, Rc<[usize]>>;

/// The stored rows by what they say, so that the ones like a posted one are found with no walk over them all.
struct Index<'t> {
    rows: &'t [Texts],
    /// The rows that say the same fields.
    shapes: Vec<(Vec<&'t str>, Vec<usize>)>,
    tables: HashMap<(usize, Vec<bool>), Table>,
    steps: usize,
}

impl<'t> Index<'t> {
    fn new(rows: &'t [Texts]) -> Self {
        let mut shapes: BTreeMap<Vec<&str>, Vec<usize>> = BTreeMap::new();
        for (i, row) in rows.iter().enumerate() {
            shapes.entry(row.keys().map(String::as_str).collect()).or_default().push(i);
        }
        Self { rows, shapes: shapes.into_iter().collect(), tables: HashMap::new(), steps: 0 }
    }

    fn spend(&mut self, steps: usize) -> Result<(), Unclear> {
        self.steps += steps;
        if self.steps > MAX_STEPS { Err(Unclear) } else { Ok(()) }
    }

    /// The rows that say nothing else than `known` where both say something, in their order.
    fn alike(&mut self, known: &Texts) -> Result<Rc<[usize]>, Unclear> {
        let mut found: Vec<Rc<[usize]>> = vec![];
        for (shape, (keys, rows)) in self.shapes.iter().enumerate() {
            let shared: Vec<bool> = keys.iter().map(|k| known.contains_key(*k)).collect();
            if !shared.contains(&true) {
                continue;
            }
            let said = |row: &Texts| -> Vec<String> { keys.iter().zip(&shared).filter(|(_, s)| **s).map(|(k, _)| row[*k].clone()).collect() };
            let wanted = said(known);
            let place = (shape, shared.clone());
            if !self.tables.contains_key(&place) {
                if self.tables.len() >= MAX_SHAPES {
                    return Err(Unclear);
                }
                let mut table: HashMap<Vec<String>, Vec<usize>> = HashMap::new();
                rows.iter().for_each(|i| table.entry(said(&self.rows[*i])).or_default().push(*i));
                self.tables.insert(place.clone(), table.into_iter().map(|(k, v)| (k, v.into())).collect());
            }
            found.extend(self.tables[&place].get(&wanted).cloned());
        }
        if let [one] = &found[..] {
            return Ok(one.clone());
        }
        let mut all: Vec<usize> = found.iter().flat_map(|rows| rows.iter().copied()).collect();
        self.spend(all.len())?;
        all.sort_unstable();
        Ok(all.into())
    }
}

/// `None` for a row the user added.
pub fn tell(drawing: &Drawing, posted: &[Json], stored: &[&dyn Model], meta: &'static TypeMeta) -> Result<Vec<Option<usize>>, Unclear> {
    let mut told = Told { drawing, meta, posted, stored, over: vec![None; posted.len()], taken: vec![false; stored.len()] };
    if told.by_what_it_says().is_err() {
        if stored.iter().any(|row| keeps(drawing, *row)) {
            return Err(Unclear);
        }
        // Nothing is kept from this caller: a row that nothing tells is a new one.
        told.by_its_place()?;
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
        // As the browser has it: two integers above 2^53 can be one.
        Value::Number(n) => n.as_f64().map_or_else(|| n.to_string(), |f| if f.fract() == 0.0 && f.abs() < 1e15 { format!("{f:.0}") } else { f.to_string() }),
        other => other.to_string(),
    }
}

fn texts(row: &Json) -> Texts {
    row.iter().filter(|(k, _)| !k.starts_with('_')).map(|(k, v)| (k.clone(), canonical(v))).collect()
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
        self.taken.get(one) == Some(&false)
    }

    fn take(&mut self, row: usize, one: usize) {
        self.over[row] = Some(one);
        self.taken[one] = true;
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

    fn by_id(&mut self) -> Result<(), Unclear> {
        let ids: Vec<Option<Value>> = self.stored.iter().map(|one| one.field("id").map(|id| id.to_wire())).collect();
        let mut at: HashMap<String, Vec<usize>> = HashMap::new();
        for (i, id) in ids.iter().enumerate().rev() {
            at.entry(id.as_ref().map(canonical).unwrap_or_default()).or_default().push(i);
        }
        for row in 0..self.posted.len() {
            let Some(said) = self.posted[row].get("id").filter(|id| !canonical(id).is_empty()) else { continue };
            // As its field reads it: " 1" is 1 for a number.
            let mut read = (self.meta.create)();
            let wanted = read.field_mut("id").and_then(|id| id.assign(said).then(|| canonical(&id.to_wire())));
            let wanted = wanted.unwrap_or_else(|| canonical(said));
            let Some(ones) = at.get_mut(&wanted) else { continue };
            let Some(one) = ones.pop() else { continue };
            if ones.last().is_some_and(|other| ids[*other] != ids[one]) {
                return Err(Unclear);
            }
            self.take(row, one);
        }
        Ok(())
    }

    fn by_what_it_says(&mut self) -> Result<(), Unclear> {
        if self.stored.is_empty() {
            return Ok(());
        }
        if self.meta.field("id").is_some_and(|id| theirs(self.drawing, self.meta, id)) {
            return self.by_id();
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
        let (mut by_all, mut by_own) = (Index::new(&seen), Index::new(&asked));
        let mut values: HashMap<&str, HashSet<&str>> = HashMap::new();
        for (key, value) in seen.iter().flatten() {
            values.entry(key).or_default().insert(value);
        }
        let mut twins: Vec<(Rc<[usize]>, Vec<usize>)> = vec![];
        let mut twins_at: HashMap<*const usize, usize> = HashMap::new();
        for row in (0..self.posted.len()).filter(|row| !added[*row]) {
            let posted = texts(&self.posted[row]);
            let mut same = by_all.alike(&posted)?;
            if same.is_empty() {
                // One with a locked value of another stored row says it is that one, changed.
                let says_another = |i: usize| {
                    seen[i].iter().any(|(k, v)| {
                        let said = posted.get(k).filter(|said| !asked[i].contains_key(k) && *said != v && !self.posted[row][k].is_null());
                        said.is_some_and(|said| values[k.as_str()].contains(said.as_str()))
                    })
                };
                let like = by_own.alike(&posted)?;
                by_own.spend(like.len())?;
                same = like.iter().copied().filter(|i| !says_another(*i)).collect();
            }
            let in_place = said.is_empty() && self.posted.len() == self.stored.len() && same.binary_search(&row).is_ok() && self.is_free(row);
            if same.len() > 1 && in_place {
                same = [row].into();
            }
            if same.len() > 1 {
                let mut at = twins_at.get(&same.as_ptr()).copied();
                if at.is_none() {
                    by_all.spend(twins.len() + same.len())?;
                    at = twins.iter().position(|(ones, _)| *ones == same);
                }
                match at {
                    Some(at) => twins[at].1.push(row),
                    None => {
                        twins_at.insert(same.as_ptr(), twins.len());
                        twins.push((same.clone(), vec![row]));
                    }
                }
            }
            if let [one] = same[..]
                && self.is_free(one)
            {
                self.take(row, one);
                counts &= numbers[row] == Some(one);
            }
        }
        // The ones that look the same are all there still, and nothing says that they are others.
        for (ones, rows) in twins {
            if rows.len() != ones.len() || !ones.iter().all(|i| self.is_free(*i)) {
                continue;
            }
            let at: Vec<_> = rows.iter().map(|row| numbers[*row]).collect();
            let said: HashSet<usize> = at.iter().flatten().copied().collect();
            if at.iter().all(Option::is_none) {
                rows.iter().zip(ones.iter()).for_each(|(row, one)| self.take(*row, *one));
            } else if ones.iter().all(|i| said.contains(i)) {
                rows.iter().zip(at).for_each(|(row, one)| one.into_iter().for_each(|one| self.take(*row, one)));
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
                self.take(row, number);
            }
            return Ok(());
        }
        if left == free && left.len() == 1 && added.iter().filter(|a| !**a).count() == self.stored.len() {
            self.take(left[0], left[0]);
            return Ok(());
        }
        let mut kept: Vec<String> = free.iter().map(|i| self.kept_by(self.stored[*i])).collect();
        kept.sort();
        kept.dedup();
        // One that is not at its place may be new, and what another one hides is not for it: only its defaults are.
        let moved = free.iter().any(|i| left.binary_search(i).is_err()) && !kept.contains(&self.kept_by(&*(self.meta.create)()));
        if kept.len() > 1 || moved {
            return Err(Unclear);
        }
        for row in left.iter().filter(|row| free.binary_search(row).is_ok()) {
            self.take(*row, *row);
        }
        let still: Vec<usize> = left.into_iter().filter(|row| self.over[*row].is_none()).collect();
        for (row, one) in still.into_iter().zip(self.free()) {
            self.take(row, one);
        }
        Ok(())
    }

    /// Only what no form writes is kept: by those values, that came with the row; then by its number or its place, when
    /// there are as many. A list that is numbered again after one is taken out says another row's.
    fn by_its_place(&mut self) -> Result<(), Unclear> {
        let number = |told: &Self, row: usize| told.number(row).ok().and_then(|(n, _)| n);
        let is_new = |told: &Self, row: usize| told.number(row).is_ok_and(|(_, added)| added);
        let left: Vec<usize> = (0..self.posted.len()).filter(|row| self.over[*row].is_none() && !is_new(self, *row)).collect();
        let not_own = |one: &dyn Model| -> Texts {
            let fields = self.meta.fields.iter().filter(|f| !self.is_own(one, f));
            fields.map(|f| (f.id.to_string(), one.field(f.id).map(|v| canonical(&v.to_wire())).unwrap_or_default())).collect()
        };
        let kept: Vec<Texts> = self.stored.iter().map(|one| not_own(*one)).collect();
        let mut by_kept = Index::new(&kept);
        for row in &left {
            let says = by_kept.alike(&texts(&self.posted[*row]))?;
            let numbered = number(self, *row).filter(|n| self.is_free(*n) && says.binary_search(n).is_ok());
            let at = says.iter().position(|i| self.is_free(*i));
            by_kept.spend(at.unwrap_or(says.len()))?;
            if let Some(one) = numbered.or(at.map(|at| says[at])) {
                self.take(*row, one);
            }
        }
        if self.posted.len() < self.stored.len() {
            return Ok(());
        }
        for row in &left {
            if self.over[*row].is_none()
                && let Some(n) = number(self, *row).filter(|n| self.is_free(*n))
            {
                self.take(*row, n);
            }
        }
        for row in left {
            if self.over[row].is_none() && self.posted.len() == self.stored.len() && self.is_free(row) {
                self.take(row, row);
            }
        }
        Ok(())
    }
}
