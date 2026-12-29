// Compare a slow save, a retried read and a timed-out write.
use mateu::prelude::*;
use std::sync::atomic::{AtomicU64, Ordering};
use tokio::time::{sleep, Duration};

static SAVES: AtomicU64 = AtomicU64::new(0);
static READS: AtomicU64 = AtomicU64::new(0);

#[ui("/slow-actions", title = "A slow, unreliable backend")]
pub struct SlowActions {
    #[field(help("How long 'Slow save' takes on the server"))] delay_seconds: i64,
}

impl Default for SlowActions {
    fn default() -> Self {
        Self {
            delay_seconds: 3,
        }
    }
}

#[actions]
impl SlowActions {
    #[button("Slow save")]
    async fn slow_save(&self) -> Message {
        sleep(Duration::from_secs(self.delay_seconds.clamp(0, 30) as u64)).await;
        let n = SAVES.fetch_add(1, Ordering::Relaxed) + 1;
        Message::success(format!("Saved — the server received {n} save(s) so far"))
    }

    #[button("Flaky read")]
    #[action(timeout_millis = 1500, idempotent = true)]
    async fn flaky_read(&self) -> Message {
        let call = READS.fetch_add(1, Ordering::Relaxed) + 1;
        if call % 2 == 1 { sleep(Duration::from_secs(4)).await; }
        Message::success(format!("Read OK on server call #{call} (the timed-out attempt was retried)"))
    }

    #[button("Write that times out")]
    #[action(timeout_millis = 1500)]
    async fn write_that_times_out(&self) -> Message {
        sleep(Duration::from_secs(4)).await;
        Message::success("Finally saved")
    }
}
