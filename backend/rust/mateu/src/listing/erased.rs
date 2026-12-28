//! The traits of the lists with the type of their rows erased: what the core works on.

use super::audit::{AuditEntry, AuditFilters, Audited};
use super::{Creatable, Crud, Deletable, Editable, Found, Hero, List, ListLook, Navigable, Offer, Query};
use crate::Model;
use crate::effect::{ActionError, UserError};
use crate::meta::TypeMeta;
use std::any::Any;
use std::pin::Pin;

pub type Pending<'a, T> = Pin<Box<dyn Future<Output = Result<T, ActionError>> + Send + 'a>>;
pub type Record = Box<dyn Model>;

fn boxed(record: impl Model) -> Record {
    Box::new(record)
}

/// The record with its type: the core only gives back what it was given.
fn typed<T: Model>(record: Record) -> Result<T, ActionError> {
    let record: Box<dyn Any> = record;
    record.downcast::<T>().map(|r| *r).map_err(|_| UserError::new(super::NO_LONGER_EXISTS).into())
}

/// A `Crud` whatever its rows are.
pub trait AnyCrud: Send + Sync {
    fn row(&self) -> &'static TypeMeta;
    fn fetch<'a>(&'a self, text: &'a str) -> Pending<'a, Vec<Record>>;
    fn get<'a>(&'a self, id: &'a str) -> Pending<'a, Option<Record>>;
    fn save(&self, record: Record) -> Pending<'_, ()>;
    fn delete<'a>(&'a self, id: &'a str) -> Pending<'a, ()>;
    fn new_record(&self) -> Record;
    fn id_of(&self, record: &dyn Model) -> Option<String>;
    fn create(&self) -> Offer;
    fn can_edit(&self) -> bool;
    fn remove(&self) -> Offer;
    fn look(&self) -> ListLook;
}

impl<T: Crud> AnyCrud for T {
    fn row(&self) -> &'static TypeMeta {
        T::Row::describe()
    }
    fn fetch<'a>(&'a self, text: &'a str) -> Pending<'a, Vec<Record>> {
        Box::pin(async move { Ok(Crud::fetch(self, text).await?.into_iter().map(boxed).collect()) })
    }
    fn get<'a>(&'a self, id: &'a str) -> Pending<'a, Option<Record>> {
        Box::pin(async move { Ok(Crud::get(self, id).await?.map(boxed)) })
    }
    fn save(&self, record: Record) -> Pending<'_, ()> {
        let record = typed(record);
        Box::pin(async move { Crud::save(self, record?).await })
    }
    fn delete<'a>(&'a self, id: &'a str) -> Pending<'a, ()> {
        Box::pin(Crud::delete(self, id))
    }
    fn new_record(&self) -> Record {
        boxed(Crud::new_record(self))
    }
    fn id_of(&self, record: &dyn Model) -> Option<String> {
        Crud::id_of(self, record.as_any().downcast_ref()?).filter(|id| !id.trim().is_empty())
    }
    fn create(&self) -> Offer {
        if Crud::can_create(self) { Crud::create_button(self) } else { Offer::Off }
    }
    fn can_edit(&self) -> bool {
        Crud::can_edit(self)
    }
    fn remove(&self) -> Offer {
        if Crud::can_delete(self) { Crud::delete_button(self) } else { Offer::Off }
    }
    fn look(&self) -> ListLook {
        Crud::look(self)
    }
}

/// A `List` whatever its rows and its filters are.
pub trait AnyListing: Send + Sync {
    fn row(&self) -> &'static TypeMeta;
    fn filters(&self) -> &'static TypeMeta;
    fn search(&self, query: Query<Record>) -> Pending<'_, Found<Record>>;
    fn searchable(&self) -> bool;
    fn look(&self) -> ListLook;
    fn hero(&self) -> Option<Hero>;
}

fn typed_query<F: Model>(query: Query<Record>) -> Result<Query<F>, ActionError> {
    let Query { text, filters, page, size, sort } = query;
    Ok(Query { text, filters: typed(filters)?, page, size, sort })
}

impl<T: List> AnyListing for T {
    fn row(&self) -> &'static TypeMeta {
        T::Row::describe()
    }
    fn filters(&self) -> &'static TypeMeta {
        T::Filters::describe()
    }
    fn search(&self, query: Query<Record>) -> Pending<'_, Found<Record>> {
        let query = typed_query(query);
        Box::pin(async move { Ok(List::search(self, query?).await?.map(boxed)) })
    }
    fn searchable(&self) -> bool {
        List::searchable(self)
    }
    fn look(&self) -> ListLook {
        List::look(self)
    }
    fn hero(&self) -> Option<Hero> {
        List::hero(self)
    }
}

pub trait AnyNavigable: Send + Sync {
    fn record(&self) -> &'static TypeMeta;
    fn view<'a>(&'a self, id: &'a str) -> Pending<'a, Option<Record>>;
}
impl<T: Navigable> AnyNavigable for T {
    fn record(&self) -> &'static TypeMeta {
        T::Detail::describe()
    }
    fn view<'a>(&'a self, id: &'a str) -> Pending<'a, Option<Record>> {
        Box::pin(async move { Ok(Navigable::view(self, id).await?.map(boxed)) })
    }
}

pub trait AnyEditable: Send + Sync {
    fn record(&self) -> &'static TypeMeta;
    fn edit<'a>(&'a self, id: &'a str) -> Pending<'a, Option<Record>>;
    fn save(&self, editor: Record) -> Pending<'_, Option<String>>;
}
impl<T: Editable> AnyEditable for T {
    fn record(&self) -> &'static TypeMeta {
        T::Editor::describe()
    }
    fn edit<'a>(&'a self, id: &'a str) -> Pending<'a, Option<Record>> {
        Box::pin(async move { Ok(Editable::edit(self, id).await?.map(boxed)) })
    }
    fn save(&self, editor: Record) -> Pending<'_, Option<String>> {
        let editor = typed(editor);
        Box::pin(async move { Editable::save(self, editor?).await })
    }
}

pub trait AnyCreatable: Send + Sync {
    fn record(&self) -> &'static TypeMeta;
    fn creation_form(&self) -> Pending<'_, Record>;
    fn create(&self, form: Record) -> Pending<'_, ()>;
}
impl<T: Creatable> AnyCreatable for T {
    fn record(&self) -> &'static TypeMeta {
        T::Form::describe()
    }
    fn creation_form(&self) -> Pending<'_, Record> {
        Box::pin(async move { Ok(boxed(Creatable::creation_form(self).await?)) })
    }
    fn create(&self, form: Record) -> Pending<'_, ()> {
        let form = typed(form);
        Box::pin(async move { Creatable::create(self, form?).await })
    }
}

pub trait AnyDeletable: Send + Sync {
    fn delete_all<'a>(&'a self, ids: &'a [String]) -> Pending<'a, ()>;
}
impl<T: Deletable> AnyDeletable for T {
    fn delete_all<'a>(&'a self, ids: &'a [String]) -> Pending<'a, ()> {
        Box::pin(Deletable::delete_all(self, ids))
    }
}

pub trait AnyAudited: Send + Sync {
    fn history(&self, query: Query<AuditFilters>) -> Pending<'_, Found<AuditEntry>>;
    fn history_label(&self) -> String;
}
impl<T: Audited> AnyAudited for T {
    fn history(&self, query: Query<AuditFilters>) -> Pending<'_, Found<AuditEntry>> {
        Box::pin(Audited::history(self, query))
    }
    fn history_label(&self) -> String {
        Audited::history_label(self)
    }
}

/// What a list lets its user do, whichever trait says it.
#[derive(Debug, Clone, Copy)]
pub struct Abilities {
    pub view: bool,
    pub edit: bool,
    pub create: Offer,
    pub remove: Offer,
}

impl Abilities {
    pub fn of(list: &dyn Model) -> Self {
        let facets = list.facets();
        let has = |offered: bool| if offered { Offer::On } else { Offer::Off };
        match facets.crud {
            Some(_) if list.meta().read_only => Self { view: true, edit: false, create: Offer::Off, remove: Offer::Off },
            Some(crud) => Self { view: true, edit: crud.can_edit(), create: crud.create(), remove: crud.remove() },
            None => Self {
                view: facets.navigable.is_some(),
                edit: facets.editable.is_some(),
                create: has(facets.creatable.is_some()),
                remove: has(facets.deletable.is_some()),
            },
        }
    }
    /// A listing with none of them only lists.
    pub fn any(self) -> bool {
        self.view || self.edit || self.create != Offer::Off || self.remove != Offer::Off
    }
}
