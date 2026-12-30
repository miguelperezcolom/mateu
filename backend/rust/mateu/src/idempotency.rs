//! A change sent twice is made once. A browser or a phone that got no answer sends its request again with the same
//! `Idempotency-Key`, and the first answer is given again.

use crate::Pending;
use std::collections::HashMap;
use std::sync::{Mutex, PoisonError};
use std::time::{Duration, Instant};

/// What a store knows of a key.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Claim {
    /// It is new, and now it is of who asks: the change is made, and then `finish` is called.
    Mine,
    /// Who claimed it before has not finished.
    Running,
    /// The answer it had.
    Answered(String),
    /// It was claimed for another request.
    Reused,
    /// There are too many running, in all or of this caller.
    Busy,
}

/// The keys already used, with what was answered. Several instances of an application must share it, or a request sent
/// again to another one makes the change again.
pub trait IdempotencyStore: Send + Sync {
    /// Looks the key up and claims it if it is new, in one step. `caller` is who asks, for a limit on each; `request` is
    /// what is asked. They are digests.
    fn claim<'a>(&'a self, key: &'a str, caller: &'a str, request: &'a str) -> Pending<'a, Claim>;

    /// The change was made, and this is its answer. With none it was refused or failed: the key is as new.
    fn finish<'a>(&'a self, key: &'a str, answer: Option<String>) -> Pending<'a, ()>;

    /// The work was cut before it ended: it may be done, half done or not. A store that cannot be told here has to let go
    /// by itself of the claims that never end.
    fn abandoned(&self, _key: &str) {}
}

struct Held {
    caller: String,
    request: String,
    since: Instant,
    used: Instant,
    answer: Option<String>,
}

/// The keys of one process, for a day.
pub struct InMemoryKeys {
    held: Mutex<HashMap<String, Held>>,
    most: usize,
    most_of_one: usize,
    keep: Duration,
}

impl Default for InMemoryKeys {
    fn default() -> Self {
        let most = |name: &str, or: u64| number(name, or) as usize;
        Self {
            held: Mutex::default(),
            most: most("MATEU_IDEMPOTENCY_MAX_ENTRIES", 2000),
            most_of_one: most("MATEU_IDEMPOTENCY_MAX_ENTRIES_PER_CALLER", 100),
            keep: Duration::from_secs(number("MATEU_IDEMPOTENCY_TTL_SECONDS", 24 * 60 * 60)),
        }
    }
}

pub(crate) fn number(name: &str, or: u64) -> u64 {
    std::env::var(name).ok().and_then(|v| v.trim().parse().ok()).filter(|n| *n > 0).unwrap_or(or)
}

impl InMemoryKeys {
    /// How many keys are kept, in all and of one caller, and for how long.
    pub fn limited(most: usize, most_of_one: usize, keep: Duration) -> Self {
        Self { held: Mutex::default(), most: most.max(1), most_of_one: most_of_one.max(1), keep }
    }

    fn held(&self) -> std::sync::MutexGuard<'_, HashMap<String, Held>> {
        self.held.lock().unwrap_or_else(PoisonError::into_inner)
    }

    fn claimed(&self, key: &str, caller: &str, request: &str) -> Claim {
        let mut held = self.held();
        let now = Instant::now();
        if held.get(key).is_some_and(|h| h.answer.is_some() && now - h.since > self.keep) {
            held.remove(key);
        }
        if let Some(known) = held.get_mut(key) {
            if known.request != request {
                return Claim::Reused;
            }
            known.used = now;
            return known.answer.clone().map_or(Claim::Running, Claim::Answered);
        }
        let running = || held.values().filter(|h| h.answer.is_none());
        if running().count() >= self.most || running().filter(|h| h.caller == caller).count() >= self.most_of_one {
            return Claim::Busy;
        }
        held.insert(key.into(), Held { caller: caller.into(), request: request.into(), since: now, used: now, answer: None });
        Claim::Mine
    }

    fn finished(&self, key: &str, answer: Option<String>) {
        let mut held = self.held();
        let Some(answer) = answer else {
            held.remove(key);
            return;
        };
        let Some(mine) = held.get_mut(key) else { return };
        let now = Instant::now();
        (mine.answer, mine.since, mine.used) = (Some(answer), now, now);
        let caller = mine.caller.clone();
        // The one used the longest ago goes, among this caller's first: nobody makes the others lose theirs.
        for (of, most) in [(Some(caller), self.most_of_one), (None, self.most)] {
            let done = |h: &Held| h.answer.is_some() && of.as_ref().is_none_or(|of| *of == h.caller);
            if held.values().filter(|h| done(h)).count() > most
                && let Some(oldest) = held.iter().filter(|(_, h)| done(h)).min_by_key(|(_, h)| h.used).map(|(k, _)| k.clone())
            {
                held.remove(&oldest);
            }
        }
    }
}

impl IdempotencyStore for InMemoryKeys {
    fn claim<'a>(&'a self, key: &'a str, caller: &'a str, request: &'a str) -> Pending<'a, Claim> {
        Box::pin(async move { Ok(self.claimed(key, caller, request)) })
    }
    fn finish<'a>(&'a self, key: &'a str, answer: Option<String>) -> Pending<'a, ()> {
        Box::pin(async move {
            self.finished(key, answer);
            Ok(())
        })
    }
    fn abandoned(&self, key: &str) {
        self.finished(key, None);
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_caller_fills_only_their_part() {
        let keys = InMemoryKeys::limited(3, 2, Duration::from_secs(60));
        assert_eq!((keys.claimed("a", "ana", "r"), keys.claimed("b", "ana", "r")), (Claim::Mine, Claim::Mine));
        assert_eq!((keys.claimed("c", "ana", "r"), keys.claimed("c", "luis", "r")), (Claim::Busy, Claim::Mine));
        assert_eq!((keys.claimed("d", "eva", "r"), keys.claimed("a", "ana", "r"), keys.claimed("a", "ana", "s")), (Claim::Busy, Claim::Running, Claim::Reused));
        for key in ["a", "b", "c"] {
            keys.finished(key, Some(key.into()));
        }
        // Of what is answered, the oldest of the same caller makes room.
        assert_eq!(keys.claimed("a", "ana", "r"), Claim::Answered("a".into()));
        assert_eq!(keys.claimed("e", "ana", "r"), Claim::Mine);
        keys.finished("e", Some("e".into()));
        assert_eq!((keys.claimed("b", "ana", "r"), keys.claimed("c", "luis", "r")), (Claim::Mine, Claim::Answered("c".into())));
        // What failed is as new.
        keys.finished("b", None);
        assert_eq!(keys.claimed("b", "ana", "s"), Claim::Mine);
    }

    #[test]
    fn an_answer_is_kept_for_a_time() {
        let keys = InMemoryKeys::limited(3, 2, Duration::ZERO);
        assert_eq!(keys.claimed("a", "ana", "r"), Claim::Mine);
        keys.finished("a", Some(String::new()));
        std::thread::sleep(Duration::from_millis(2));
        assert_eq!(keys.claimed("a", "ana", "s"), Claim::Mine);
    }
}
