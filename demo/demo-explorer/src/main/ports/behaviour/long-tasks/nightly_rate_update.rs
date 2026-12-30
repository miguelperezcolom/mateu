// Run five steps and report completion.
use mateu::prelude::*;
#[ui("/long-tasks", title = "Nightly rate update")]
#[derive(Default)]
pub struct NightlyRateUpdate {}

#[actions]
impl NightlyRateUpdate {
    #[button("Update 5 rate plans")]
    async fn update(&self) -> Message {
        for _ in 1..=5 {
            tokio::time::sleep(std::time::Duration::from_millis(600)).await;
        }
        Message::success("Rates updated — All 5 rate plans were recalculated")
    }
}
