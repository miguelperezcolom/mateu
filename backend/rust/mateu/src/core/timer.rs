//! Waiting without a runtime: one thread that wakes whoever has waited enough.

use std::collections::BTreeMap;
use std::future::poll_fn;
use std::sync::{Condvar, Mutex, Once, PoisonError};
use std::task::{Poll, Waker};
use std::time::{Duration, Instant};

type Waiting = BTreeMap<(Instant, u64), Waker>;
/// Who waits, and how many have.
static WAITING: Mutex<(Waiting, u64)> = Mutex::new((BTreeMap::new(), 0));
static CHANGED: Condvar = Condvar::new();
static STARTED: Once = Once::new();

/// Its place among those that wait, given back when it is dropped.
struct Place((Instant, u64));
impl Drop for Place {
    fn drop(&mut self) {
        WAITING.lock().unwrap_or_else(PoisonError::into_inner).0.remove(&self.0);
    }
}

pub async fn sleep(time: Duration) {
    let until = Instant::now() + time;
    let mut place: Option<Place> = None;
    poll_fn(|context| {
        if Instant::now() >= until {
            return Poll::Ready(());
        }
        STARTED.call_once(|| drop(std::thread::Builder::new().name("mateu-timer".into()).spawn(run)));
        let mut waiting = WAITING.lock().unwrap_or_else(PoisonError::into_inner);
        let at = place.get_or_insert_with(|| {
            waiting.1 += 1;
            Place((until, waiting.1))
        });
        waiting.0.insert(at.0, context.waker().clone());
        CHANGED.notify_one();
        Poll::Pending
    })
    .await;
}

fn run() {
    let mut waiting = WAITING.lock().unwrap_or_else(PoisonError::into_inner);
    loop {
        let now = Instant::now();
        waiting = match waiting.0.keys().next().copied() {
            Some(first) if first.0 <= now => {
                let waker = waiting.0.remove(&first);
                drop(waiting);
                if let Some(waker) = waker {
                    waker.wake();
                }
                WAITING.lock().unwrap_or_else(PoisonError::into_inner)
            }
            Some(first) => CHANGED.wait_timeout(waiting, first.0 - now).unwrap_or_else(PoisonError::into_inner).0,
            None => CHANGED.wait(waiting).unwrap_or_else(PoisonError::into_inner),
        };
    }
}
