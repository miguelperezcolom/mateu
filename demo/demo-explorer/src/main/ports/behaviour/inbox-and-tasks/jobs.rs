// Run five steps and report completion.
use mateu::prelude::*;
use std::sync::{LazyLock, Mutex};

static INBOX: LazyLock<Mutex<Vec<&str>>> = LazyLock::new(|| Mutex::new(vec!["Welcome — This is the demo inbox"]));

#[ui("/inbox-and-tasks", title = "Jobs")]
#[derive(Default)]
pub struct Jobs {}

#[actions]
impl Jobs {
    #[button("Rebuild index")]
    async fn rebuild_index(&self) -> Message {
        for _ in 1..=5 {
            tokio::time::sleep(std::time::Duration::from_millis(700)).await;
        }
        INBOX.lock().unwrap().insert(0, "Index rebuilt — 5 shards");
        Message::success("Done — The index was rebuilt")
    }

    #[button("Export in the background")]
    #[action(background = true)]
    fn export_in_the_background(&self) -> Message {
        tokio::spawn(async {
            tokio::time::sleep(std::time::Duration::from_secs(3)).await;
            INBOX.lock().unwrap().insert(0, "Export ready — Your export finished in the background");
        });
        Message::new("Export started — you will find it in the inbox in a few seconds")
    }

    #[button("Inbox")]
    fn notifications_list(&self) -> Message { Message::new(INBOX.lock().unwrap().join("\n")) }
}
