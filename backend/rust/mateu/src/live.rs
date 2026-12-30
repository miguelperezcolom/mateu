//! What the server says without being asked, over one open stream for each browser: a value of the header, a change in
//! an inbox, who else has a record open.

use crate::Pending;
use crate::inbox::AppNotification;
use std::collections::{BTreeMap, HashMap, VecDeque};
use std::future::poll_fn;
use std::sync::{Arc, Mutex, MutexGuard, PoisonError};
use std::task::{Poll, Waker};
use std::time::SystemTime;

fn locked<T>(what: &Mutex<T>) -> MutexGuard<'_, T> {
    what.lock().unwrap_or_else(PoisonError::into_inner)
}

/// One thing that happened, for the streams it is of.
#[derive(Debug, Clone, PartialEq)]
pub(crate) enum Change {
    Header {
        id: String,
        value: String,
    },
    /// Of everybody when `user` is not said. With neither an entry nor a removed one, the inbox is read again.
    Inbox {
        user: Option<String>,
        entry: Option<Box<AppNotification>>,
        removed: Option<String>,
    },
    Presence {
        scope: String,
        record: String,
    },
    /// While the application is being written, for the browsers that follow that: the event.
    Definitions(String),
}

/// What one stream has not sent yet.
#[derive(Default)]
struct Line {
    waiting: VecDeque<Change>,
    waker: Option<Waker>,
    /// Too much is waiting: it ends, and the browser starts again from what there is.
    cut: bool,
}

/// The streams that are open, by the number of each.
type Lines = HashMap<u64, Arc<Mutex<Line>>>;

#[derive(Default)]
struct Hub {
    header: Mutex<BTreeMap<String, String>>,
    lines: Mutex<(u64, Lines)>,
}

/// Tells the open sessions of an application with `app(…, live_updates = true)` that something changed. Keep a clone of the one
/// given to `Mateu::new().live(…)`. It reaches the sessions of this process: with several instances, say it in each.
#[derive(Clone, Default)]
pub struct Live(Arc<Hub>);

impl std::fmt::Debug for Live {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.write_str("Live")
    }
}

impl Live {
    pub fn new() -> Self {
        Self::default()
    }

    /// A value of the header, by the id it has in `AppShell::header_values`, for every session: the ones open now and
    /// the ones that come later.
    pub fn header_value(&self, id: impl Into<String>, value: impl Into<String>) {
        let (id, value) = (id.into(), value.into());
        locked(&self.0.header).insert(id.clone(), value.clone());
        self.tell(Change::Header { id, value });
    }

    /// An entry that is new or has changed in the inbox of a user, by the name of their `Identity`. Store it first: this
    /// only shows it.
    pub fn notify(&self, user: impl Into<String>, entry: AppNotification) {
        self.tell(Change::Inbox { user: Some(user.into()), entry: Some(Box::new(entry)), removed: None });
    }

    /// The same in the inbox of everybody.
    pub fn notify_all(&self, entry: AppNotification) {
        self.tell(Change::Inbox { user: None, entry: Some(Box::new(entry)), removed: None });
    }

    /// An entry is no longer in the inbox of a user.
    pub fn remove(&self, user: impl Into<String>, id: impl Into<String>) {
        self.tell(Change::Inbox { user: Some(user.into()), entry: None, removed: Some(id.into()) });
    }

    /// Several things changed in the inbox of a user: their sessions read it again.
    pub fn refresh(&self, user: impl Into<String>) {
        self.tell(Change::Inbox { user: Some(user.into()), entry: None, removed: None });
    }

    pub(crate) fn header_values(&self) -> BTreeMap<String, String> {
        locked(&self.0.header).clone()
    }

    pub(crate) fn tell(&self, change: Change) {
        const MOST: usize = 1000;
        let lines: Vec<_> = locked(&self.0.lines).1.values().cloned().collect();
        for line in lines {
            let mut line = locked(&line);
            if line.waiting.len() < MOST {
                line.waiting.push_back(change.clone());
            } else {
                line.cut = true;
            }
            if let Some(waker) = line.waker.take() {
                waker.wake();
            }
        }
    }

    pub(crate) fn follow(&self) -> Following {
        let mut lines = locked(&self.0.lines);
        lines.0 += 1;
        let (at, line) = (lines.0, Arc::<Mutex<Line>>::default());
        lines.1.insert(at, line.clone());
        Following { hub: self.0.clone(), at, line }
    }
}

/// The changes since it was made, until it is dropped.
pub(crate) struct Following {
    hub: Arc<Hub>,
    at: u64,
    line: Arc<Mutex<Line>>,
}

impl Following {
    /// `None`: it was cut.
    pub async fn next(&self) -> Option<Change> {
        poll_fn(|context| {
            let mut line = locked(&self.line);
            if line.cut {
                return Poll::Ready(None);
            }
            match line.waiting.pop_front() {
                Some(change) => Poll::Ready(Some(change)),
                None => {
                    line.waker = Some(context.waker().clone());
                    Poll::Pending
                }
            }
        })
        .await
    }
}

impl Drop for Following {
    fn drop(&mut self) {
        locked(&self.hub.lines).1.remove(&self.at);
    }
}

/// Somebody with a record open in a tab of their browser.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct PresenceMember {
    /// The name of their `Identity`.
    pub user: String,
    pub tab: String,
    /// They have changes that are not saved.
    pub editing: bool,
    pub since: SystemTime,
    pub last_seen: SystemTime,
}

/// What a store calls when who is on a record changes: with its scope and its record.
pub type PresenceChanged = Arc<dyn Fn(&str, &str) + Send + Sync>;

/// Who has each record open (`app(…, presence = true)`). Several instances of an application must share it, or their users do
/// not see each other. `scope` is an application and `record` a record in it: what they say is for Mateu.
pub trait PresenceStore: Send + Sync {
    /// Somebody opened a record, or still has it. Of the same user and tab there is one, with its first `since`.
    /// `false`: there is no room.
    fn touch<'a>(&'a self, scope: &'a str, record: &'a str, member: PresenceMember) -> Pending<'a, bool>;
    fn leave<'a>(&'a self, scope: &'a str, record: &'a str, user: &'a str, tab: &'a str) -> Pending<'a, ()>;
    /// Who was seen after a moment, the first to come first.
    fn members<'a>(&'a self, scope: &'a str, record: &'a str, seen_after: SystemTime) -> Pending<'a, Vec<PresenceMember>>;
    /// Forgets who was last seen before a moment: a store whose entries end by themselves has nothing to do.
    fn expire(&self, _seen_before: SystemTime) -> Pending<'_, ()> {
        Box::pin(async { Ok(()) })
    }
    /// Asked once, at the start. With a store that cannot say it, the others see a change within ten seconds.
    fn on_change(&self, _changed: PresenceChanged) {}
}

type Members = HashMap<(String, String), PresenceMember>;

/// Who has each record open, for one process.
#[derive(Default)]
pub struct InMemoryPresence {
    records: Mutex<HashMap<(String, String), Members>>,
    changed: Mutex<Option<PresenceChanged>>,
}

impl InMemoryPresence {
    const RECORDS: usize = 10_000;
    const OF_A_RECORD: usize = 50;
    const OF_A_USER: usize = 50;

    fn tell(&self, scope: &str, record: &str) {
        let changed = locked(&self.changed).clone();
        if let Some(changed) = changed {
            changed(scope, record);
        }
    }

    fn touched(&self, scope: &str, record: &str, member: PresenceMember) -> bool {
        let (of, who) = ((scope.to_string(), record.to_string()), (member.user.clone(), member.tab.clone()));
        let mut records = locked(&self.records);
        let known = records.get_mut(&of).and_then(|members| members.get_mut(&who));
        let news = known.as_ref().is_none_or(|known| known.editing != member.editing);
        if let Some(known) = known {
            *known = PresenceMember { since: known.since, ..member };
        } else {
            let open = records.values().flat_map(HashMap::keys).filter(|(user, _)| *user == member.user).count();
            let full = records.get(&of).map_or(records.len() >= Self::RECORDS, |members| members.len() >= Self::OF_A_RECORD);
            if full || open >= Self::OF_A_USER {
                return false;
            }
            records.entry(of).or_default().insert(who, member);
        }
        drop(records);
        if news {
            self.tell(scope, record);
        }
        true
    }

    /// Takes out the ones that are `gone`.
    fn without(&self, only: Option<(&str, &str)>, gone: impl Fn(&PresenceMember) -> bool) {
        let mut changed = vec![];
        locked(&self.records).retain(|(scope, record), members| {
            if only.is_none_or(|only| only == (scope, record)) {
                let before = members.len();
                members.retain(|_, member| !gone(member));
                if members.len() < before {
                    changed.push((scope.clone(), record.clone()));
                }
            }
            !members.is_empty()
        });
        changed.iter().for_each(|(scope, record)| self.tell(scope, record));
    }
}

impl PresenceStore for InMemoryPresence {
    fn touch<'a>(&'a self, scope: &'a str, record: &'a str, member: PresenceMember) -> Pending<'a, bool> {
        Box::pin(async move { Ok(self.touched(scope, record, member)) })
    }
    fn leave<'a>(&'a self, scope: &'a str, record: &'a str, user: &'a str, tab: &'a str) -> Pending<'a, ()> {
        Box::pin(async move {
            self.without(Some((scope, record)), |member| member.user == user && member.tab == tab);
            Ok(())
        })
    }
    fn members<'a>(&'a self, scope: &'a str, record: &'a str, seen_after: SystemTime) -> Pending<'a, Vec<PresenceMember>> {
        Box::pin(async move {
            let records = locked(&self.records);
            let all = records.get(&(scope.to_string(), record.to_string())).into_iter().flat_map(HashMap::values);
            let mut seen: Vec<_> = all.filter(|m| m.last_seen > seen_after).cloned().collect();
            seen.sort_by(|a, b| (a.since, &a.user).cmp(&(b.since, &b.user)));
            Ok(seen)
        })
    }
    fn expire(&self, seen_before: SystemTime) -> Pending<'_, ()> {
        Box::pin(async move {
            self.without(None, |member| member.last_seen < seen_before);
            Ok(())
        })
    }
    fn on_change(&self, changed: PresenceChanged) {
        *locked(&self.changed) = Some(changed);
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::time::Duration;

    fn member(user: &str, editing: bool, seconds: u64) -> PresenceMember {
        let at = SystemTime::UNIX_EPOCH + Duration::from_secs(seconds);
        PresenceMember { user: user.into(), tab: "t".into(), editing, since: at, last_seen: at }
    }

    #[tokio::test]
    async fn a_change_is_told_and_a_heartbeat_is_not() {
        let (store, heard) = (InMemoryPresence::default(), Arc::<Mutex<Vec<String>>>::default());
        let hear = heard.clone();
        store.on_change(Arc::new(move |scope, record| locked(&hear).push(format!("{scope}/{record}"))));
        for (editing, seconds) in [(false, 1), (false, 2), (true, 3)] {
            assert!(store.touched("s", "r", member("ana", editing, seconds)));
        }
        let seen = store.members("s", "r", SystemTime::UNIX_EPOCH).await.unwrap();
        assert_eq!((seen.len(), seen[0].since, seen[0].last_seen), (1, member("", false, 1).since, member("", false, 3).since));
        store.leave("s", "r", "ana", "t").await.unwrap();
        store.touched("s", "r2", member("bob", false, 1));
        store.expire(member("", false, 60).since).await.unwrap();
        assert_eq!(*locked(&heard), ["s/r", "s/r", "s/r", "s/r2", "s/r2"]);
        assert!(locked(&store.records).is_empty());
    }

    #[test]
    fn there_is_an_end_to_who_is_kept() {
        let store = InMemoryPresence::default();
        for n in 0..InMemoryPresence::OF_A_RECORD {
            assert!(store.touched("s", "r", member(&format!("p{n}"), false, 1)));
        }
        assert!(!store.touched("s", "r", member("one more", false, 1)) && store.touched("s", "r", member("p0", true, 1)));
        for n in 0..InMemoryPresence::OF_A_USER {
            assert!(store.touched("s", &format!("r{n}"), member("busy", false, 1)));
        }
        assert!(!store.touched("s", "another", member("busy", false, 1)));
    }

    #[tokio::test]
    async fn who_does_not_read_is_cut() {
        let live = Live::new();
        let (slow, fast) = (live.follow(), live.follow());
        for n in 0..1001 {
            live.refresh("ana");
            assert!(fast.next().await.is_some(), "{n}");
        }
        assert_eq!(slow.next().await, None);
        drop((slow, fast));
        assert!(locked(&live.0.lines).1.is_empty());
    }
}
