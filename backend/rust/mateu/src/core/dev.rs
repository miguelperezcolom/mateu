//! While an application is being written: its definitions are read again when they change, and the open browsers draw
//! what they show again. Off unless it is asked for (`MateuBuilder::live_reload`, `MATEU_DEV=true`).

use super::Parts;
use super::live::event;
use super::timer::sleep;
use crate::definitions::Definitions;
use crate::live::{Change, Following, Live};
use crate::uploads::Chunks;
use crate::{Mateu, Pending};
use serde_json::json;
use std::collections::BTreeMap;
use std::future::poll_fn;
use std::path::{Path, PathBuf};
use std::pin::pin;
use std::sync::{Arc, PoisonError, RwLock, Weak};
use std::task::Poll;
use std::time::{Duration, SystemTime};

pub const EVENTS: &str = "/mateu/dev/events";
pub const RELOAD: &str = "/mateu/dev/reload";
const LOOK: Duration = Duration::from_millis(300);
const SETTLED: Duration = Duration::from_millis(50);
const PING: Duration = Duration::from_secs(15);

pub struct Dev {
    latest: RwLock<Arc<Definitions>>,
    browsers: Live,
    /// Another one is another start of the server.
    boot_id: String,
}

/// The files under a folder, with what changes in them when they do.
type Files = BTreeMap<PathBuf, (u64, Option<SystemTime>)>;

fn files(folder: &Path, out: &mut Files) {
    for entry in std::fs::read_dir(folder).into_iter().flatten().flatten() {
        if entry.file_type().is_ok_and(|kind| kind.is_dir()) {
            files(&entry.path(), out);
        } else if let Ok(about) = std::fs::metadata(entry.path()) {
            out.insert(entry.path(), (about.len(), about.modified().ok()));
        }
    }
}

/// Whether a file is of the whole application and not of a page.
fn is_of_the_app(file: &Path) -> bool {
    let name = |path: Option<&Path>| path.and_then(Path::file_name).map(|n| n.to_string_lossy().into_owned()).unwrap_or_default();
    let named = matches!(&*name(Some(file)), "routes.yaml" | "routes.yml" | "sources.yaml" | "project.yaml" | "actions.yaml" | "types.yaml");
    if named || matches!(&*name(file.parent()), "translations" | "environments") {
        return true;
    }
    // Of one that is gone nobody knows what it was.
    let Ok(text) = std::fs::read_to_string(file) else { return true };
    let kind = text.lines().find_map(|line| line.strip_prefix("type:")).unwrap_or_default().trim().trim_matches(['"', '\'']);
    matches!(kind, "UI" | "Routes" | "AppShell" | "App" | "Project" | "Environment" | "Translations" | "Actions" | "Types" | "Sources")
}

impl Dev {
    pub fn new(definitions: Arc<Definitions>) -> Self {
        Self { latest: RwLock::new(definitions), browsers: Live::new(), boot_id: super::state::random_id() }
    }

    pub fn latest(&self) -> Arc<Definitions> {
        self.latest.read().unwrap_or_else(PoisonError::into_inner).clone()
    }

    pub fn events(&self) -> Events {
        Events { hello: Some(self.boot_id.clone()), following: self.browsers.follow() }
    }
}

/// Looks at the folder until the application is gone.
pub(super) fn watch(parts: Weak<Parts>, folder: PathBuf) {
    let there = |folder: &Path| {
        let mut out = Files::new();
        files(folder, &mut out);
        out
    };
    let mut seen = there(&folder);
    let look = move || {
        loop {
            std::thread::sleep(LOOK);
            let Some(parts) = parts.upgrade() else { return };
            let mut now = there(&folder);
            if now == seen {
                continue;
            }
            // Not one that is half written.
            loop {
                std::thread::sleep(SETTLED);
                let later = there(&folder);
                if later == now {
                    break;
                }
                now = later;
            }
            let changed: std::collections::BTreeSet<_> = now.iter().filter(|(f, about)| seen.get(*f) != Some(about)).map(|(f, _)| f).collect();
            let changed: Vec<PathBuf> = changed.into_iter().chain(seen.keys().filter(|f| !now.contains_key(*f))).cloned().collect();
            seen = now;
            parts.read_again();
            let named = |f: &PathBuf| format!("specs/ui/{}", f.strip_prefix(&folder).unwrap_or(f).display()).replace('\\', "/");
            let scope = if changed.iter().any(|f| is_of_the_app(f)) { "app" } else { "page" };
            parts.tell_browsers(json!({"type": "specs-changed", "files": changed.iter().map(named).collect::<Vec<_>>(), "scope": scope}).to_string());
        }
    };
    drop(std::thread::Builder::new().name("mateu-dev".into()).spawn(look));
}

impl Parts {
    /// What cannot be read leaves the ones there were.
    fn read_again(&self) {
        let Some(dev) = &self.dev else { return };
        match dev.latest().read_again(&self.registry, &*self.log) {
            Ok(definitions) => *dev.latest.write().unwrap_or_else(PoisonError::into_inner) = Arc::new(definitions),
            Err(why) => (self.log)(&format!("Live reload: the definitions stay as they were: {}", why.0)),
        }
    }

    fn tell_browsers(&self, event: String) {
        if let Some(dev) = &self.dev {
            dev.browsers.tell(Change::Definitions(event));
        }
    }
}

impl Mateu {
    pub(crate) fn dev(&self) -> Option<&Dev> {
        self.0.dev.as_ref()
    }

    /// With the definitions as they are now: a request has the same ones from its start to its end.
    pub(crate) fn as_it_is_now(&self) -> Self {
        Self(self.0.clone(), self.dev().map_or_else(|| self.1.clone(), Dev::latest))
    }

    /// Every open browser draws again: the page it shows, or all of the application.
    pub(crate) fn reload(&self, whole: bool) {
        self.0.read_again();
        self.0.tell_browsers(json!({"type": "reload", "scope": if whole { "app" } else { "page" }}).to_string());
    }
}

/// What a browser is told, until it leaves.
pub struct Events {
    hello: Option<String>,
    following: Following,
}

impl Chunks for Events {
    fn next(&mut self) -> Pending<'_, Option<Vec<u8>>> {
        Box::pin(async {
            if let Some(boot_id) = self.hello.take() {
                return Ok(Some(event(&json!({"type": "hello", "bootId": boot_id}))));
            }
            let (mut time, mut change) = (pin!(sleep(PING)), pin!(self.following.next()));
            let change = poll_fn(|context| match change.as_mut().poll(context) {
                Poll::Ready(change) => Poll::Ready(Some(change)),
                Poll::Pending => time.as_mut().poll(context).map(|()| None),
            });
            Ok(match change.await {
                None => Some(event(&json!({"type": "ping"}))),
                Some(Some(Change::Definitions(said))) => Some(format!("data: {said}\n\n").into_bytes()),
                Some(_) => None,
            })
        })
    }
}
