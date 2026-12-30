//! The stream of an application, and who else has a record open.

use super::access;
use super::increment::Increment;
use super::request::{Answer, Exchange, Rq, final_address};
use super::shell::moment;
use super::timer::sleep;
use super::way::text_of;
use crate::Mateu;
use crate::Pending;
use crate::effect::{ActionError, Forbidden};
use crate::live::{Change, Following, PresenceMember};
use crate::uploads::Chunks;
use serde_json::{Value, json};
use std::future::poll_fn;
use std::pin::pin;
use std::sync::atomic::Ordering::Relaxed;
use std::task::Poll;
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};

pub const UPDATES: &str = "_live-updates";
const PRESENCE: &str = "_presence";
/// Who has not been seen for this long is gone: a tab says it is there every ten seconds.
const GONE: Duration = Duration::from_secs(30);
/// A stream that says nothing says so this often, and it is not open forever: the browser opens another.
const HEARTBEAT: Duration = Duration::from_secs(20);
const LONGEST: Duration = Duration::from_secs(300);

/// What a caller may follow of an application.
#[derive(Debug, Clone)]
pub struct Followed {
    scope: String,
    user: Option<String>,
    presence: bool,
}

/// The record a page is about, by its address in the application and its type. The page of a new one is of none.
fn record_of(route: &str, view: &str) -> Option<String> {
    const LONGEST: usize = 512;
    let path = final_address(route.split(['?', '#']).next().unwrap_or_default());
    let path = path.trim_matches('/');
    let path = path.strip_suffix("/edit").or_else(|| path.strip_suffix("/view")).unwrap_or(path);
    let none = path.is_empty() || path == "new" || path.ends_with("/new") || path.chars().count() > LONGEST || view.chars().count() > LONGEST;
    (!none).then(|| format!("{path}|{view}"))
}

fn header_value(id: &str, value: &str) -> Value {
    json!({"type": "UpdateHeaderValue", "data": {"id": id, "value": value}})
}

impl Mateu {
    /// The other people on a record: one entry for each, who edits if any of their tabs does.
    async fn others(&self, scope: &str, record: &str, user: &str) -> Result<(bool, Value), ActionError> {
        let members = self.presence().members(scope, record, SystemTime::now() - GONE).await?;
        let is_there = members.iter().any(|m| m.user == user);
        let mut others: Vec<PresenceMember> = vec![];
        for member in members.into_iter().filter(|m| m.user != user) {
            match others.iter_mut().find(|m| m.user == member.user) {
                Some(known) => known.editing |= member.editing,
                None => others.push(member),
            }
        }
        let name = |m: &PresenceMember| m.user.chars().take(80).collect::<String>();
        let since = |m: &PresenceMember| moment(m.since.duration_since(UNIX_EPOCH).unwrap_or_default().as_secs());
        let entries: Vec<_> = others.iter().map(|m| json!({"name": name(m), "editing": m.editing, "since": since(m)})).collect();
        Ok((is_there, json!({"type": "PresenceChanged", "data": {"key": record, "entries": entries}})))
    }

    /// Forgets the tabs that went silent, every few seconds at most.
    async fn sweep(&self) -> Result<(), ActionError> {
        let now = SystemTime::now();
        let seconds = now.duration_since(UNIX_EPOCH).unwrap_or_default().as_secs();
        let last = self.swept().load(Relaxed);
        if seconds.abs_diff(last) < 5 || self.swept().compare_exchange(last, seconds, Relaxed, Relaxed).is_err() {
            return Ok(());
        }
        self.presence().expire(now - GONE).await
    }
}

impl Exchange<'_> {
    /// What the application of the request has on. `None`: it is of no application.
    fn application(&self) -> Result<Option<(bool, Followed, String)>, ActionError> {
        let (rq, registry) = (self.rq, self.mateu.registry());
        let named = rq.server_side_type.as_deref();
        let scope = format!("{}|{}", self.request.base_url, named.unwrap_or_default());
        let followed = |presence| Followed { scope, user: self.user().map(String::from), presence };
        let app = match named.and_then(|name| registry.by_name(name)) {
            // A page does not turn on what its application has not.
            Some(page) if page.app.is_none() => return Ok(None),
            Some(app) => Some(app),
            None => registry.app(),
        };
        if let Some(app) = app {
            access::ensure_may_open(self.who(), app)?;
            let (live, presence) = super::app::live_of(app, &*(app.create)());
            let mount = super::registry::normalize_route(app.route.as_deref().unwrap_or_default());
            return Ok(Some((live, followed(presence), mount.into())));
        }
        let Some((base, shell)) = self.authored_app()? else { return Ok(None) };
        Ok(Some((shell["liveUpdates"] == true, followed(shell["presence"] == true), base)))
    }

    /// The part of the application's stream that is known when it starts, and a tab that says which record it has open.
    pub async fn followed_by_the_shell(&self) -> Answer {
        match self.rq.action_id.as_str() {
            UPDATES => {
                let Some((live, followed, _)) = self.application()? else {
                    return Err(Forbidden("only an application is followed".into()).into());
                };
                if !live {
                    return Ok(Some(Increment::default()));
                }
                let _ = self.followed.set(followed);
                let now = self.mateu.live().header_values();
                Ok(Some(now.iter().map(|(id, value)| Increment::command(header_value(id, value))).fold(Increment::default(), Increment::and)))
            }
            PRESENCE => self.present().await.map(Some),
            _ => Ok(None),
        }
    }

    async fn present(&self) -> Result<Increment, ActionError> {
        let nothing = Increment::default();
        let Some((_, followed, mount)) = self.application()?.filter(|(_, f, _)| f.presence) else { return Ok(nothing) };
        let Some(user) = &followed.user else { return Ok(nothing) };
        let text = |name: &str| self.rq.parameters.get(name).filter(|v| !v.is_null()).map(text_of).unwrap_or_default();
        let (route, view, state) = (final_address(&text("route")), text("view").trim().to_string(), text("state"));
        let Some(record) = record_of(&route, &view) else { return Ok(nothing) };
        // Who may not open it learns nothing of it, and is not shown there. It is judged where it is kept too.
        let path = record.rsplit_once('|').map_or("", |(path, _)| path);
        if ![route.as_str(), path].iter().all(|at| self.may_open_record(at, &view, &mount)) {
            return Ok(nothing);
        }
        let (scope, tab) = (followed.scope.as_str(), text("tab").chars().take(64).collect::<String>());
        self.mateu.sweep().await?;
        if state == "leave" {
            self.mateu.presence().leave(scope, &record, user, &tab).await?;
            return Ok(nothing);
        }
        let now = SystemTime::now();
        let member = PresenceMember { user: user.clone(), tab, editing: state == "editing", since: now, last_seen: now };
        self.mateu.presence().touch(scope, &record, member).await?;
        Ok(Increment::command(self.mateu.others(scope, &record, user).await?.1))
    }

    /// Whether the caller could open the page of a record: at its address, alone and under the application's.
    fn may_open_record(&self, route: &str, view: &str, mount: &str) -> bool {
        if access::has_unsafe_segments(route) {
            return false;
        }
        let page = match view {
            "" => None,
            name => match self.mateu.registry().by_name(name) {
                Some(page) => Some(page),
                None => return false,
            },
        };
        let path = route.split(['?', '#']).next().unwrap_or_default().trim_matches('/').to_string();
        let under = if mount.is_empty() || path == mount || path.starts_with(&format!("{mount}/")) { path.clone() } else { format!("{mount}/{path}") };
        [path, under].into_iter().all(|at| {
            let rq = Rq { server_side_type: page.map(|p| p.name.into()), route: at, ..Rq::default() };
            let there = Exchange { rq: &rq, ..*self };
            let list = page.filter(|p| p.is_list());
            let opens = |list| {
                let record = rq.path().strip_suffix("/edit").or_else(|| rq.path().strip_suffix("/view")).unwrap_or(rq.path());
                let (base, id) = record.rsplit_once('/').unwrap_or(("", record));
                there.opens_record(list, base, id, false)
            };
            page.is_none_or(|p| access::ensure_may_open(self.who(), p).is_ok())
                && there.ensure_open_route(&rq.route).is_ok()
                && there.ensure_open_pages().is_ok()
                && list.is_none_or(opens)
        })
    }
}

/// The changes a caller may see, as events, until it is dropped or its time ends.
pub struct Stream {
    mateu: Mateu,
    followed: Followed,
    following: Following,
    beat: Instant,
    ends: Instant,
    every: Duration,
}

pub fn event(answer: &Value) -> Vec<u8> {
    format!("data: {answer}\n\n").into_bytes()
}

impl Stream {
    /// `following`: from before the first answer, or what changed between them is lost.
    pub fn new(mateu: Mateu, followed: Followed, following: Following) -> Self {
        Self::lasting(mateu, followed, following, HEARTBEAT, LONGEST)
    }

    fn lasting(mateu: Mateu, followed: Followed, following: Following, every: Duration, longest: Duration) -> Self {
        let now = Instant::now();
        Self { mateu, followed, following, beat: now + every, ends: now + longest, every }
    }

    /// What the caller is told of a change, if it is theirs.
    async fn told(&self, change: Change) -> Result<Option<Value>, ActionError> {
        let own = self.followed.user.as_deref();
        Ok(match change {
            Change::Header { id, value } => Some(header_value(&id, &value)),
            Change::Inbox { user, entry, removed } => (user.is_none() || user.as_deref() == own).then(|| {
                let data = json!({"notification": entry.map(|e| e.wire()), "removedId": removed});
                json!({"type": "NotificationsChanged", "data": super::build::obj(data)})
            }),
            Change::Definitions(_) => None,
            Change::Presence { scope, record } => {
                let Some(user) = own.filter(|_| self.followed.presence && scope == self.followed.scope) else { return Ok(None) };
                let (is_there, others) = self.mateu.others(&scope, &record, user).await?;
                is_there.then_some(others)
            }
        })
    }
}

impl Chunks for Stream {
    fn next(&mut self) -> Pending<'_, Option<Vec<u8>>> {
        Box::pin(async {
            loop {
                let now = Instant::now();
                if now >= self.ends {
                    return Ok(None);
                }
                let mut time = pin!(sleep(self.beat.min(self.ends).saturating_duration_since(now)));
                let mut change = pin!(self.following.next());
                let change = poll_fn(|context| match change.as_mut().poll(context) {
                    Poll::Ready(change) => Poll::Ready(Some(change)),
                    Poll::Pending => time.as_mut().poll(context).map(|()| None),
                })
                .await;
                let answer = match change {
                    None if Instant::now() < self.beat => continue,
                    None => {
                        self.mateu.sweep().await?;
                        Increment::default()
                    }
                    Some(None) => return Ok(None),
                    Some(Some(change)) => match self.told(change).await? {
                        Some(command) => Increment::command(command),
                        None => continue,
                    },
                };
                self.beat = Instant::now() + self.every;
                return Ok(Some(event(&answer.wire())));
            }
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_record_is_its_address_and_its_type() {
        for same in ["/orders/7", "orders/7/edit", "orders/7/view?tab=2", "//orders//7/"] {
            assert_eq!(record_of(same, "Order").as_deref(), Some("orders/7|Order"), "{same}");
        }
        for none in ["orders/new", "new", "/", "", &"a".repeat(600)] {
            assert_eq!(record_of(none, "Order"), None, "{none}");
        }
    }

    #[tokio::test]
    async fn a_quiet_stream_says_it_is_there_and_ends() {
        let mateu = Mateu::new().build().unwrap();
        let followed = Followed { scope: "|".into(), user: Some("ana".into()), presence: true };
        let following = mateu.live().follow();
        let mut stream = Stream::lasting(mateu.clone(), followed, following, Duration::from_millis(20), Duration::from_millis(90));
        mateu.live().refresh("luis");
        let mut events = vec![];
        while let Some(event) = stream.next().await.unwrap() {
            events.push(String::from_utf8(event).unwrap());
        }
        assert!((2..=4).contains(&events.len()) && events.iter().all(|e| e.starts_with("data: {") && !e.contains("NotificationsChanged")), "{events:?}");
    }
}
