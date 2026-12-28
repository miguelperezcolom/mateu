// The dates set the length of each bar and progress fills a percentage of it.
use mateu::prelude::*;

#[ui("/exhibition-tasks")]
#[derive(Default)]
pub struct ExhibitionTasks {}

impl Page for ExhibitionTasks {
    fn component(&self) -> Option<Component> {
        Some(Gantt::new(vec![
            wire::GanttTaskDto::new().id("t1").title("Select the works")
                .start("2026-10-01").end("2026-10-20").progress(100.0),
            wire::GanttTaskDto::new().id("t2").title("Negotiate the loans")
                .start("2026-10-10").end("2026-11-15").progress(70.0),
        ]).into())
    }
}
