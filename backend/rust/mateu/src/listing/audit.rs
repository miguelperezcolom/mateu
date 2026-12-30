//! The history of the changes of the records of a list: a button, and the dialog it opens.

use super::columns::FULL_WIDTH;
use super::erased::{AnyAudited, AnyListing, Record};
use super::lists::Served;
use super::{Found, Hero, List, ListLook, Query};
use crate::component::Json;
use crate::core::access;
use crate::core::build::{Node, new_id, obj};
use crate::core::increment::Increment;
use crate::core::naming::humanize;
use crate::core::request::Rq;
use crate::effect::ActionError;
use crate::effect::Pending;
use crate::meta::{FieldMeta, TypeMeta};
use crate::{Model, model};
use serde_json::{Value, json};
use std::collections::BTreeSet;

/// In the state of the dialog: its searches are of the history, not of the list.
const MARKER: &str = "_mateuAuditHistory";

/// One change of one field. The entries of one save have the same `when`, and are shown together.
#[model]
#[derive(Debug, Clone, Default, PartialEq)]
pub struct AuditEntry {
    /// `2026-11-02T10:30:00`
    #[field(date_time, group_by)]
    pub when: String,
    pub who: Option<String>,
    pub action: Option<String>,
    pub field: Option<String>,
    pub old_value: Option<String>,
    pub new_value: Option<String>,
}

#[model]
#[derive(Debug, Clone, Default, PartialEq)]
pub struct AuditFilters {
    #[field(date)]
    pub date_from: Option<String>,
    #[field(date)]
    pub date_to: Option<String>,
    pub action: Option<String>,
    pub field: Option<String>,
    pub value: Option<String>,
}

/// A `Crud` or a `List` whose records have a history. The entries about a field the caller may not see are left
/// out here: `history` answers them all.
pub trait Audited: Send + Sync {
    fn history(&self, query: Query<AuditFilters>) -> impl Future<Output = Result<Found<AuditEntry>, ActionError>> + Send;
    fn history_label(&self) -> String {
        "History".into()
    }
}

/// How the dialog is drawn: a listing like any other.
#[model]
#[derive(Default)]
struct History;

impl List for History {
    type Row = AuditEntry;
    type Filters = AuditFilters;
    async fn search(&self, _: Query<AuditFilters>) -> Result<Found<AuditEntry>, ActionError> {
        Ok(vec![].into())
    }
    fn searchable(&self) -> bool {
        true
    }
}

pub fn is_of_the_history(rq: &Rq) -> bool {
    rq.action_id == "search" && rq.component_state.get(MARKER) == Some(&Value::Bool(true))
}

/// The letters and digits of a name: `unitPrice`, `unit_price` and `Unit price` are the same field.
fn plain(name: &str) -> String {
    name.chars().filter(|c| c.is_alphanumeric()).flat_map(char::to_lowercase).collect()
}

/// The names of the fields the caller may not see, at any depth, and of the ones of the record itself they may.
#[derive(Default)]
struct Kept {
    own: BTreeSet<String>,
    hidden: BTreeSet<String>,
    shown: BTreeSet<String>,
}

impl Kept {
    fn note(&mut self, list: &Served, record: &TypeMeta, hidden: bool, above: &mut Vec<&'static str>) {
        const DEEPEST: usize = 6;
        for field in &record.fields {
            let hides = hidden || !access::may_read(list.ex.who(), field);
            let label = field.label.clone().unwrap_or_else(|| humanize(field.id));
            let names = [plain(field.id), plain(&label), plain(&list.drawing().t(&label))];
            if hides && above.is_empty() {
                self.own.extend(names.iter().cloned());
            }
            if hides {
                self.hidden.extend(names);
            } else if above.is_empty() {
                self.shown.extend(names);
            }
            let inner = field.nested().or_else(|| FieldMeta::row(field));
            if let Some(inner) = inner.filter(|i| above.len() < DEEPEST && !above.contains(&i.name)) {
                above.push(inner.name);
                self.note(list, inner, hides, above);
                above.pop();
            }
        }
    }

    /// Whether an entry is about a hidden field, or about something inside one: `lines[2].cost`, `Unit cost`.
    fn holds(&self, entry: &AuditEntry) -> bool {
        let Some(name) = entry.field.as_deref() else { return false };
        if self.own.contains(&plain(name)) {
            return true;
        }
        if self.shown.contains(&plain(name)) {
            return false;
        }
        let words: Vec<String> = name.split(|c: char| !c.is_alphanumeric()).map(plain).filter(|w| !w.is_empty()).collect();
        (0..words.len()).any(|from| (from + 1..=words.len()).any(|to| self.hidden.contains(&words[from..to].concat())))
    }
}

/// The history as this caller may see it.
struct Trail<'a> {
    audited: &'a dyn AnyAudited,
    kept: Kept,
}

impl Trail<'_> {
    /// The total and the pages of the application count entries whose existence is not this caller's to know: the
    /// history is read from its start and paged here.
    async fn read(&self, query: Query<AuditFilters>) -> Result<Found<AuditEntry>, ActionError> {
        const STEP: usize = 500;
        const MOST: usize = 10_000;
        if self.kept.hidden.is_empty() {
            return self.audited.history(query).await;
        }
        let mut all: Vec<AuditEntry> = vec![];
        let mut last: Vec<AuditEntry> = vec![];
        let mut size = STEP;
        for page in 0.. {
            let found = self.audited.history(Query { page, size, ..query.clone() }).await?;
            let (rows, total) = (found.rows, found.total);
            // One that answers the same whatever the page has said it all.
            if rows.is_empty() || rows == last {
                break;
            }
            all.extend(rows.iter().cloned());
            if total.is_none_or(|total| all.len() >= total) || all.len() >= MOST {
                break;
            }
            // It answers no more than these at a time.
            if page == 0 && rows.len() < size {
                size = rows.len();
            }
            last = rows;
        }
        all.retain(|entry| !self.kept.holds(entry));
        let total = all.len();
        let rows = all.into_iter().skip(query.page.saturating_mul(query.size)).take(query.size).collect();
        Ok(Found::page(rows, total))
    }
}

impl AnyListing for Trail<'_> {
    fn row(&self) -> &'static TypeMeta {
        AuditEntry::describe()
    }
    fn filters(&self) -> &'static TypeMeta {
        AuditFilters::describe()
    }
    fn search(&self, query: Query<Record>) -> Pending<'_, Found<Record>> {
        Box::pin(async move {
            let Query { text, filters, page, size, sort } = query;
            let filters = filters.as_any().downcast_ref::<AuditFilters>().cloned().unwrap_or_default();
            Ok(self.read(Query { text, filters, page, size, sort }).await?.map(|entry| Box::new(entry) as Record))
        })
    }
    fn searchable(&self) -> bool {
        true
    }
    fn look(&self) -> ListLook {
        ListLook::default()
    }
    fn hero(&self) -> Option<Hero> {
        None
    }
}

impl Served<'_> {
    /// The dialog, or a search in it.
    pub async fn history(&self, list: &dyn Model) -> Result<Increment, ActionError> {
        let facets = list.facets();
        let Some(audited) = facets.audited else { return Ok(Increment::default()) };
        if self.ex.rq.action_id == "search" {
            let mut kept = Kept::default();
            let records = [Some(self.meta), facets.crud.map(|c| c.row()), facets.listing.map(|l| l.row())];
            let forms = [facets.navigable.map(|n| n.record()), facets.editable.map(|e| e.record())];
            records.into_iter().chain(forms).flatten().for_each(|record| kept.note(self, record, false, &mut vec![]));
            return self.search_listing(list, &Trail { audited, kept }, &self.ex.rq.component_state, None).await;
        }
        let mut drawn = Self { meta: History::describe(), only_changed: false, ..self.clone() }.draw(&History);
        let grid = drawn["children"][0]["children"].as_array_mut().and_then(Vec::pop);
        // It says the type of the audited list: every action of the dialog is asked of it.
        let content: Json = obj(json!({
            "type": "ServerSide", "id": new_id(), "serverSideType": self.meta.name, "route": self.ex.rq.consumed_route,
            "initialData": {MARKER: true}, "style": FULL_WIDTH, "actions": drawn["actions"], "triggers": drawn["triggers"], "children": [grid],
        }));
        let title = self.drawing().t("History");
        let props = json!({"headerTitle": title, "width": "80vw", "height": "70vh", "resizable": true, "closeButtonOnHeader": false, "content": content});
        let dialog = Node::new("Dialog", props).id(&new_id()).done();
        Ok(Increment::fragment(json!({"targetComponentId": self.ex.rq.initiator, "component": dialog, "action": "Add"})))
    }
}
