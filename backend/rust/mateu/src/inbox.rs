//! The bell and the search of an application's shell: what its `app` struct says when they are asked, and where the
//! messages sent to the inbox are kept.

use crate::context::RequestContext;
use crate::effect::{ActionError, Effect, IntoEffect, Pending, UserError};
use crate::wire::MessageActionDto;
use serde_json::{Value, json};
use std::collections::{HashMap, VecDeque};
use std::sync::{Mutex, MutexGuard, PoisonError};

/// An entry of the inbox. The `id` tells it from the others: another entry with the same one takes its place.
#[derive(Debug, Clone, Default, PartialEq)]
pub struct AppNotification {
    pub id: String,
    pub title: String,
    pub text: Option<String>,
    /// Where a click on it goes.
    pub route: Option<String>,
    pub unread: bool,
    /// When it came, as the user reads it.
    pub when: Option<String>,
    /// The inbox groups by it.
    pub category: Option<String>,
    /// `success`, `info`, `warning`, `error` or `contrast`.
    pub variant: Option<String>,
    pub resolved: bool,
    pub actions: Vec<MessageActionDto>,
    /// A click asks [`Notifications::detail`], instead of going to `route`.
    pub has_detail: bool,
}

impl AppNotification {
    /// An unread one.
    pub fn new(id: impl Into<String>, title: impl Into<String>) -> Self {
        Self { id: id.into(), title: title.into(), unread: true, ..Self::default() }
    }

    pub(crate) fn wire(&self) -> Value {
        crate::core::build::obj(json!({
            "id": self.id, "title": self.title, "text": self.text, "route": self.route, "unread": self.unread, "when": self.when,
            "category": self.category, "variant": self.variant, "resolved": self.resolved, "actions": self.actions, "hasDetail": self.has_detail,
        }))
        .into()
    }
}

/// The inbox of the caller, for the bell of the shell. It is of the struct with `app`.
///
/// The browser only says ids. The ones given here are always of entries that `notifications` answers for the same
/// caller, and an action is always one its entry offers.
pub trait Notifications: Send + Sync {
    /// The caller's entries, and nobody else's.
    fn notifications(&self, request: &RequestContext) -> impl Future<Output = Result<Vec<AppNotification>, ActionError>> + Send;
    fn mark_read(&self, ids: &[String], request: &RequestContext) -> impl Future<Output = Result<(), ActionError>> + Send;
    /// Runs an action of an entry. What it answers happens, and the list is shown again.
    fn act(&self, _id: &str, _action_id: &str, _request: &RequestContext) -> impl Future<Output = Result<Effect, ActionError>> + Send {
        async { Err(UserError::new("This notification has no actions").into()) }
    }
    fn dismiss(&self, _ids: &[String], _request: &RequestContext) -> impl Future<Output = Result<(), ActionError>> + Send {
        async { Ok(()) }
    }
    /// What opens for an entry with `has_detail`: a drawer or a dialog.
    fn detail(&self, _id: &str, _request: &RequestContext) -> impl Future<Output = Result<Effect, ActionError>> + Send {
        async { ().into_effect() }
    }
}

/// `Notifications` whatever its type is.
#[doc(hidden)]
pub trait AnyNotifications: Send + Sync {
    fn notifications<'a>(&'a self, request: &'a RequestContext) -> Pending<'a, Vec<AppNotification>>;
    fn mark_read<'a>(&'a self, ids: &'a [String], request: &'a RequestContext) -> Pending<'a, ()>;
    fn act<'a>(&'a self, id: &'a str, action_id: &'a str, request: &'a RequestContext) -> Pending<'a, Effect>;
    fn dismiss<'a>(&'a self, ids: &'a [String], request: &'a RequestContext) -> Pending<'a, ()>;
    fn detail<'a>(&'a self, id: &'a str, request: &'a RequestContext) -> Pending<'a, Effect>;
}
impl<T: Notifications> AnyNotifications for T {
    fn notifications<'a>(&'a self, request: &'a RequestContext) -> Pending<'a, Vec<AppNotification>> {
        Box::pin(Notifications::notifications(self, request))
    }
    fn mark_read<'a>(&'a self, ids: &'a [String], request: &'a RequestContext) -> Pending<'a, ()> {
        Box::pin(Notifications::mark_read(self, ids, request))
    }
    fn act<'a>(&'a self, id: &'a str, action_id: &'a str, request: &'a RequestContext) -> Pending<'a, Effect> {
        Box::pin(Notifications::act(self, id, action_id, request))
    }
    fn dismiss<'a>(&'a self, ids: &'a [String], request: &'a RequestContext) -> Pending<'a, ()> {
        Box::pin(Notifications::dismiss(self, ids, request))
    }
    fn detail<'a>(&'a self, id: &'a str, request: &'a RequestContext) -> Pending<'a, Effect> {
        Box::pin(Notifications::detail(self, id, request))
    }
}

/// Something found by the search of the shell.
#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct SearchHit {
    pub label: String,
    pub description: Option<String>,
    pub route: Option<String>,
    /// The results are grouped by it.
    pub category: Option<String>,
}

impl SearchHit {
    pub fn new(label: impl Into<String>, route: impl Into<String>) -> Self {
        Self { label: label.into(), route: Some(route.into()), ..Self::default() }
    }

    pub(crate) fn wire(&self) -> Value {
        let props = json!({"label": self.label, "description": self.description, "route": self.route, "category": self.category});
        crate::core::build::obj(props).into()
    }
}

/// The command palette (Ctrl+K) finds the application's records too, not only its menu. It is of the struct with
/// `app`, and is asked while the user types: answer a few of each kind, and only what the caller may see.
pub trait GlobalSearch: Send + Sync {
    fn global_search(&self, text: &str, request: &RequestContext) -> impl Future<Output = Result<Vec<SearchHit>, ActionError>> + Send;
}

/// `GlobalSearch` whatever its type is.
#[doc(hidden)]
pub trait AnyGlobalSearch: Send + Sync {
    fn global_search<'a>(&'a self, text: &'a str, request: &'a RequestContext) -> Pending<'a, Vec<SearchHit>>;
}
impl<T: GlobalSearch> AnyGlobalSearch for T {
    fn global_search<'a>(&'a self, text: &'a str, request: &'a RequestContext) -> Pending<'a, Vec<SearchHit>> {
        Box::pin(GlobalSearch::global_search(self, text, request))
    }
}

/// Where the messages with the persistence `inbox` are kept, for each user by name. By default in memory
/// ([`InMemoryInbox`]); with several instances, or to keep them after a restart, implement it over your store.
pub trait InboxStore: Send + Sync {
    /// Adds an entry; one with the same id is replaced.
    fn add<'a>(&'a self, user: &'a str, entry: AppNotification) -> Pending<'a, ()>;
    /// The user's entries, the newest first.
    fn list<'a>(&'a self, user: &'a str) -> Pending<'a, Vec<AppNotification>>;
    fn mark_read<'a>(&'a self, user: &'a str, ids: &'a [String]) -> Pending<'a, ()>;
    fn dismiss<'a>(&'a self, user: &'a str, ids: &'a [String]) -> Pending<'a, ()>;
}

/// The inboxes in the memory of the process: the last 100 entries of each of the last 10,000 users.
#[derive(Debug, Default)]
pub struct InMemoryInbox(Mutex<Inboxes>);

#[derive(Debug, Default)]
struct Inboxes {
    /// The newest entry first, and when the inbox was last used.
    of: HashMap<String, (u64, VecDeque<AppNotification>)>,
    uses: u64,
}

impl InMemoryInbox {
    const ENTRIES: usize = 100;
    const USERS: usize = 10_000;

    fn inboxes(&self) -> MutexGuard<'_, Inboxes> {
        self.0.lock().unwrap_or_else(PoisonError::into_inner)
    }

    fn change(&self, user: &str, change: impl FnOnce(&mut VecDeque<AppNotification>)) {
        let mut all = self.inboxes();
        all.uses += 1;
        let now = all.uses;
        if let Some((used, entries)) = all.of.get_mut(user) {
            *used = now;
            change(entries);
        }
    }
}

impl InboxStore for InMemoryInbox {
    fn add<'a>(&'a self, user: &'a str, entry: AppNotification) -> Pending<'a, ()> {
        {
            let mut all = self.inboxes();
            if !all.of.contains_key(user) {
                if all.of.len() >= Self::USERS
                    && let Some(oldest) = all.of.iter().min_by_key(|(_, (used, _))| *used).map(|(name, _)| name.clone())
                {
                    all.of.remove(&oldest);
                }
                all.of.insert(user.into(), Default::default());
            }
        }
        self.change(user, |entries| {
            entries.retain(|e| e.id != entry.id);
            entries.push_front(entry);
            entries.truncate(Self::ENTRIES);
        });
        Box::pin(async { Ok(()) })
    }
    fn list<'a>(&'a self, user: &'a str) -> Pending<'a, Vec<AppNotification>> {
        let mut out = vec![];
        self.change(user, |entries| out = entries.iter().cloned().collect());
        Box::pin(async { Ok(out) })
    }
    fn mark_read<'a>(&'a self, user: &'a str, ids: &'a [String]) -> Pending<'a, ()> {
        self.change(user, |entries| entries.iter_mut().filter(|e| ids.contains(&e.id)).for_each(|e| e.unread = false));
        Box::pin(async { Ok(()) })
    }
    fn dismiss<'a>(&'a self, user: &'a str, ids: &'a [String]) -> Pending<'a, ()> {
        self.change(user, |entries| entries.retain(|e| !ids.contains(&e.id)));
        Box::pin(async { Ok(()) })
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[tokio::test]
    async fn an_inbox_keeps_the_newest() {
        let store = InMemoryInbox::default();
        for n in 0..=InMemoryInbox::ENTRIES {
            store.add("ana", AppNotification::new(n.to_string(), "x")).await.unwrap();
        }
        store.add("ana", AppNotification::new("50", "again")).await.unwrap();
        let kept = store.list("ana").await.unwrap();
        assert_eq!((kept.len(), kept[0].title.as_str(), kept[1].id.as_str()), (InMemoryInbox::ENTRIES, "again", "100"));
        assert!(kept.iter().all(|e| e.id != "0"));
        assert!(store.list("luis").await.unwrap().is_empty());
    }

    #[tokio::test]
    async fn the_user_who_has_not_come_for_longest_is_forgotten() {
        let store = InMemoryInbox::default();
        for n in 0..InMemoryInbox::USERS {
            store.add(&n.to_string(), AppNotification::new("1", "x")).await.unwrap();
        }
        store.list("0").await.unwrap();
        store.add("new", AppNotification::new("1", "x")).await.unwrap();
        assert_eq!((store.list("0").await.unwrap().len(), store.list("1").await.unwrap().len()), (1, 0));
    }
}
