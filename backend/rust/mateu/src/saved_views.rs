//! The searches a user keeps of a list, on the server: they find them in any browser.

use crate::component::Json;
use crate::effect::{Pending, UserError};
use serde_json::{Value, json};
use std::collections::HashMap;
use std::sync::{Mutex, MutexGuard, PoisonError};

#[derive(Debug, Clone, Default, PartialEq)]
pub struct SavedView {
    pub name: String,
    /// What the search has, by its key in the state: `searchText`, `<field>`, `<field>_from`…
    pub values: Json,
    /// The list opens with it.
    pub preferred: bool,
}

impl SavedView {
    pub(crate) fn wire(&self) -> Value {
        json!({"name": self.name, "values": self.values, "isDefault": self.preferred})
    }
}

/// Where the saved views are. Mateu checks each request before it calls the store: `owner` is always the name of the
/// caller, and what is saved has an end. `scope` is the list.
pub trait SavedViewStore: Send + Sync {
    /// In the order they were first saved.
    fn list<'a>(&'a self, owner: &'a str, scope: &'a str) -> Pending<'a, Vec<SavedView>>;
    /// In the place of the one with the same name, when there is one. A preferred one is the only one.
    fn save<'a>(&'a self, owner: &'a str, scope: &'a str, view: SavedView) -> Pending<'a, ()>;
    fn delete<'a>(&'a self, owner: &'a str, scope: &'a str, name: &'a str) -> Pending<'a, ()>;
    /// The list opens with this one and no other; with `None`, with none.
    fn prefer<'a>(&'a self, owner: &'a str, scope: &'a str, name: Option<&'a str>) -> Pending<'a, ()>;
}

type Views = HashMap<String, HashMap<String, Vec<SavedView>>>;

/// The ones of a process: they are lost when it ends.
#[derive(Debug, Default)]
pub struct InMemorySavedViews(Mutex<Views>);

impl InMemorySavedViews {
    pub const OWNERS: usize = 10_000;
    pub const OF_AN_OWNER: usize = 500;

    fn views(&self) -> MutexGuard<'_, Views> {
        self.0.lock().unwrap_or_else(PoisonError::into_inner)
    }
}

impl SavedViewStore for InMemorySavedViews {
    fn list<'a>(&'a self, owner: &'a str, scope: &'a str) -> Pending<'a, Vec<SavedView>> {
        Box::pin(async move { Ok(self.views().get(owner).and_then(|own| own.get(scope)).cloned().unwrap_or_default()) })
    }

    fn save<'a>(&'a self, owner: &'a str, scope: &'a str, view: SavedView) -> Pending<'a, ()> {
        Box::pin(async move {
            let mut all = self.views();
            if !all.contains_key(owner) && all.len() >= Self::OWNERS {
                return Err(UserError::new("Saved views are full on this server. Try again later.").into());
            }
            let there = all.get(owner);
            let at = there.and_then(|own| own.get(scope)?.iter().position(|v| v.name == view.name));
            if at.is_none() && there.is_some_and(|own| own.values().map(Vec::len).sum::<usize>() >= Self::OF_AN_OWNER) {
                return Err(UserError::new("You have too many saved views. Delete some first.").into());
            }
            let list = all.entry(owner.into()).or_default().entry(scope.into()).or_default();
            if view.preferred {
                list.iter_mut().for_each(|v| v.preferred = false);
            }
            match at {
                Some(at) => list[at] = view,
                None => list.push(view),
            }
            Ok(())
        })
    }

    fn delete<'a>(&'a self, owner: &'a str, scope: &'a str, name: &'a str) -> Pending<'a, ()> {
        Box::pin(async move {
            let mut all = self.views();
            let Some(own) = all.get_mut(owner) else { return Ok(()) };
            if let Some(list) = own.get_mut(scope) {
                list.retain(|v| v.name != name);
            }
            own.retain(|_, list| !list.is_empty());
            all.retain(|_, own| !own.is_empty());
            Ok(())
        })
    }

    fn prefer<'a>(&'a self, owner: &'a str, scope: &'a str, name: Option<&'a str>) -> Pending<'a, ()> {
        Box::pin(async move {
            let mut all = self.views();
            let list = all.get_mut(owner).and_then(|own| own.get_mut(scope));
            list.into_iter().flatten().for_each(|v| v.preferred = Some(v.name.as_str()) == name);
            Ok(())
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[tokio::test]
    async fn there_is_an_end_to_what_an_owner_keeps() {
        let store = InMemorySavedViews::default();
        let view = |n: usize| SavedView { name: format!("v{n}"), ..SavedView::default() };
        for n in 0..InMemorySavedViews::OF_AN_OWNER {
            store.save("ana", &format!("list {}", n % 20), view(n)).await.unwrap();
        }
        assert!(store.save("ana", "list 0", view(1000)).await.is_err());
        assert!(store.save("ana", "another list", view(1000)).await.is_err());
        assert_eq!(store.views()["ana"].len(), 20, "a list with nothing in it is not kept");
        store.save("ana", "list 0", view(0)).await.unwrap();
        store.save("bob", "list 0", view(1000)).await.unwrap();
        store.delete("bob", "list 0", "v1000").await.unwrap();
        assert_eq!(store.views().len(), 1);
    }
}
