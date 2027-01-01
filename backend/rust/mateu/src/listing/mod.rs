//! Lists of records: CRUDs, listings, matrices, subresources and routed tabs.
//!
//! ```
//! use mateu::prelude::*;
//!
//! #[model]
//! #[derive(Default)]
//! struct Guest {
//!     id: String,
//!     name: String,
//! }
//!
//! #[ui("/guests", title = "Guests")]
//! #[derive(Default)]
//! struct Guests;
//!
//! impl Crud for Guests {
//!     type Row = Guest;
//!     async fn fetch(&self, _text: &str) -> Result<Vec<Guest>, ActionError> {
//!         Ok(vec![])
//!     }
//!     async fn get(&self, _id: &str) -> Result<Option<Guest>, ActionError> {
//!         Ok(None)
//!     }
//!     async fn save(&self, _guest: Guest) -> Result<(), ActionError> {
//!         Ok(())
//!     }
//!     async fn delete(&self, _id: &str) -> Result<(), ActionError> {
//!         Ok(())
//!     }
//! }
//! # let _ = Mateu::new().page::<Guests>().build().unwrap();
//! ```

pub mod audit;
mod columns;
mod erased;
mod export;
mod islands;
mod lists;
mod records;
mod search;

pub use audit::{AuditEntry, AuditFilters, Audited};
pub use erased::{AnyAudited, AnyCreatable, AnyCrud, AnyDeletable, AnyEditable, AnyListing, AnyNavigable};
pub(crate) use islands::OnScreen;
pub(crate) use lists::before;

use crate::component::Json;
use crate::effect::ActionError;
use crate::export::ExportFormat;
use crate::{Model, model};
use serde_json::Value;

pub(crate) const NO_LONGER_EXISTS: &str = "This record no longer exists. Reload the list to see the current records.";

/// Whether a list shows one of its own buttons.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq)]
pub enum Offer {
    #[default]
    On,
    Disabled,
    Off,
}

/// A list the framework filters, sorts and pages, with the forms to create, see and change its records.
///
/// Implement it on a `#[ui]` or `#[model]` struct. The fields of that struct are what the list is about (a parent's
/// id): the route or the page that embeds the list fills them, never the browser.
pub trait Crud: Send + Sync {
    type Row: Model + Default;

    /// The records; `text` is what the user searches for. The framework checks it and the filters again.
    fn fetch(&self, text: &str) -> impl Future<Output = Result<Vec<Self::Row>, ActionError>> + Send;
    fn get(&self, id: &str) -> impl Future<Output = Result<Option<Self::Row>, ActionError>> + Send;
    /// Stores a new record or a changed one.
    fn save(&self, record: Self::Row) -> impl Future<Output = Result<(), ActionError>> + Send;
    fn delete(&self, id: &str) -> impl Future<Output = Result<(), ActionError>> + Send;

    /// What the creation form starts from: the place for generated values.
    fn new_record(&self) -> Self::Row {
        Self::Row::default()
    }
    /// The id of a record: its field `id`, unless told otherwise.
    fn id_of(&self, record: &Self::Row) -> Option<String> {
        id_of(record)
    }
    fn can_create(&self) -> bool {
        true
    }
    fn can_edit(&self) -> bool {
        true
    }
    fn can_delete(&self) -> bool {
        true
    }
    /// The button New.
    fn create_button(&self) -> Offer {
        Offer::On
    }
    /// The button Delete.
    fn delete_button(&self) -> Offer {
        Offer::On
    }
    fn look(&self) -> ListLook {
        ListLook::default()
    }
}

/// A list its own code searches, with its own filters. What else it does is said by the traits it implements
/// besides: `Navigable`, `Editable`, `Creatable`, `Deletable`.
pub trait List: Send + Sync {
    type Row: Model + Default;
    /// A `#[model]` whose fields are the filters; `NoFilters` for none.
    type Filters: Model + Default;

    fn search(&self, query: Query<Self::Filters>) -> impl Future<Output = Result<Found<Self::Row>, ActionError>> + Send;

    /// Whether it has a box for free text.
    fn searchable(&self) -> bool {
        false
    }
    fn look(&self) -> ListLook {
        ListLook::default()
    }
    /// A header over the list, which then waits for the user to search.
    fn hero(&self) -> Option<Hero> {
        None
    }
}

/// A row opens its detail.
pub trait Navigable: List {
    type Detail: Model;
    fn view(&self, id: &str) -> impl Future<Output = Result<Option<Self::Detail>, ActionError>> + Send;
}

/// A row opens a form to change it.
pub trait Editable: List {
    type Editor: Model;
    fn edit(&self, id: &str) -> impl Future<Output = Result<Option<Self::Editor>, ActionError>> + Send;
    /// Answers the id of the record to show next; `None` goes back to the list.
    fn save(&self, editor: Self::Editor) -> impl Future<Output = Result<Option<String>, ActionError>> + Send;
}

/// The list has a button New.
pub trait Creatable: List {
    type Form: Model;
    fn creation_form(&self) -> impl Future<Output = Result<Self::Form, ActionError>> + Send;
    fn create(&self, form: Self::Form) -> impl Future<Output = Result<(), ActionError>> + Send;
}

/// The list has a button Delete, for the selected rows.
pub trait Deletable: List {
    fn delete_all(&self, ids: &[String]) -> impl Future<Output = Result<(), ActionError>> + Send;
}

/// How a list looks. The page size can also be an option of its struct: `page_size = 50`.
#[derive(Debug, Clone, Default)]
pub struct ListLook {
    /// The actions on the selected rows, in a bar over them.
    pub bulk_bar: bool,
    /// The next page comes when the user reaches the end of the rows, instead of a pager: for a list that is read on
    /// and on. `search` is called page by page either way.
    pub infinite_scrolling: bool,
    /// It opens empty and searches when the user asks, not as it opens.
    pub waits_for_search: bool,
    pub page_size: Option<u32>,
    /// `table`, `list`, `cards`, `masterDetail` or `auto`.
    pub grid_layout: Option<String>,
    /// The layouts the user can switch between.
    pub grid_layouts: Vec<String>,
    /// The files its user can take the list away in: all of what the search and the filters on the screen find.
    pub exports: Vec<ExportFormat>,
}

#[derive(Debug, Clone, Default)]
pub struct Hero {
    pub title: String,
    pub subtitle: Option<String>,
    pub image: Option<String>,
}

/// A list with no filters.
#[model]
#[derive(Debug, Clone, Default)]
pub struct NoFilters;

/// What the user searches for.
#[derive(Debug, Clone)]
pub struct Query<F> {
    pub text: String,
    pub filters: F,
    /// The first one is 0.
    pub page: usize,
    pub size: usize,
    pub sort: Vec<Sort>,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Sort {
    pub field: String,
    pub descending: bool,
}

/// What a search found: all of it, and the framework sorts and pages it; or one page of it and how many there are.
#[derive(Debug, Clone)]
pub struct Found<T> {
    pub rows: Vec<T>,
    pub total: Option<usize>,
    pub page_size: Option<usize>,
    /// The totals of the whole list, in the shape of the wire, instead of the ones of the rows here.
    pub summary: Option<Value>,
}

impl<T> Found<T> {
    pub fn page(rows: Vec<T>, total: usize) -> Self {
        Self { rows, total: Some(total), page_size: None, summary: None }
    }
    pub fn page_size(mut self, size: usize) -> Self {
        self.page_size = Some(size);
        self
    }
    pub fn summary(mut self, summary: Value) -> Self {
        self.summary = Some(summary);
        self
    }
    fn map<U>(self, change: impl FnMut(T) -> U) -> Found<U> {
        Found { rows: self.rows.into_iter().map(change).collect(), total: self.total, page_size: self.page_size, summary: self.summary }
    }
}

impl<T> From<Vec<T>> for Found<T> {
    fn from(rows: Vec<T>) -> Self {
        Self { rows, total: None, page_size: None, summary: None }
    }
}

/// A block on a scale, in a column: a span of a trace, a progress.
#[derive(Debug, Clone, Default, PartialEq)]
pub struct Bar {
    pub start: f64,
    pub length: f64,
    pub scale: f64,
    pub tone: Option<String>,
    pub label: Option<String>,
}

impl Bar {
    pub fn new(start: f64, length: f64, scale: f64) -> Self {
        Self { start, length, scale, ..Self::default() }
    }
    pub fn percent(done: f64) -> Self {
        Self::new(0.0, done, 100.0)
    }
    pub fn tone(mut self, tone: impl Into<String>) -> Self {
        self.tone = Some(tone.into());
        self
    }
    pub fn label(mut self, label: impl Into<String>) -> Self {
        self.label = Some(label.into());
        self
    }
}

impl crate::FieldValue for Bar {
    fn kind() -> crate::meta::Kind {
        crate::meta::Kind::Bar
    }
    fn to_wire(&self) -> Value {
        serde_json::json!({"start": self.start, "length": self.length, "scale": self.scale, "tone": self.tone, "label": self.label})
    }
    fn from_wire(value: &Value) -> Option<Self> {
        let number = |name: &str| value.get(name).and_then(Value::as_f64).unwrap_or(0.0);
        let text = |name: &str| value.get(name).and_then(Value::as_str).map(String::from);
        value.is_object().then(|| Self { start: number("start"), length: number("length"), scale: number("scale"), tone: text("tone"), label: text("label") })
    }
    fn blank() -> Option<Self> {
        Some(Self::default())
    }
}

/// A value as the text that names it.
pub(crate) fn text_of(value: &Value) -> String {
    value.as_str().map_or_else(|| if value.is_null() { String::new() } else { value.to_string() }, String::from)
}

/// The id a request gives, however it is typed.
pub(crate) fn id_in(values: &Json) -> Option<String> {
    values.get("id").map(text_of).filter(|id| !id.is_empty())
}

fn id_of(record: &dyn Model) -> Option<String> {
    record.field("id").map(|f| text_of(&f.to_wire())).filter(|id| !id.trim().is_empty())
}
