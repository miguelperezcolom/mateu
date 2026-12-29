// Run five steps and report completion.
use mateu::prelude::*;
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
        Message::success("Done — The index was rebuilt")
    }
}
