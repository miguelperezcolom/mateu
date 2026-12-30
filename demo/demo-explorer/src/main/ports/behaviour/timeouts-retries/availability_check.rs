// The first availability call exceeds the timeout and the retry succeeds.
use mateu::prelude::*;
use std::sync::atomic::{AtomicU64, Ordering};
use tokio::time::{sleep, Duration};

static CALLS: AtomicU64 = AtomicU64::new(0);

#[ui("/availability", title = "Availability")]
#[derive(Default)]
pub struct AvailabilityCheck;

#[actions]
impl AvailabilityCheck {
    #[button("Slow check")]
    #[action(timeout_millis = 1500)]
    async fn slow_check(&self) -> Message {
        sleep(Duration::from_secs(4)).await;
        Message::new("You will not see this")
    }
    #[button("Flaky check")]
    #[action(timeout_millis = 1500, idempotent = true)]
    async fn flaky_check(&self) -> Message {
        let n = CALLS.fetch_add(1, Ordering::Relaxed) + 1;
        if n % 2 == 1 { sleep(Duration::from_secs(3)).await; }
        Message::new(format!("Room 214 is available (call #{n})"))
    }
}
