// Show a custom busy label while saving and keep Ping available.
use mateu::prelude::*;
use tokio::time::{sleep, Duration};

#[ui("/busy-buttons", title = "Busy buttons")]
pub struct BusyButtons {
    delay_seconds: u64,
    notes: String,
}

impl Default for BusyButtons {
    fn default() -> Self { Self { delay_seconds: 3, notes: String::new() } }
}

#[actions]
impl BusyButtons {
    #[button("Save")]
    #[action(busy_label = "Saving…")]
    async fn save(&self) -> Message {
        sleep(Duration::from_secs(self.delay_seconds.min(30))).await;
        Message::new("Saved")
    }
    #[button("Publish")]
    async fn publish(&self) -> Message {
        sleep(Duration::from_secs(self.delay_seconds.min(30))).await;
        Message::new("Published")
    }
    #[button("Ping")]
    fn ping(&self) -> Message { Message::new("Pong — the screen stayed usable") }
}
