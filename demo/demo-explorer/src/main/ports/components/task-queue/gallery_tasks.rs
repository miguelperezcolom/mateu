// The selected task belongs to the Today group.
use mateu::prelude::*;

#[ui("/gallery-tasks")]
#[derive(Default)]
pub struct GalleryTasks {}

impl Page for GalleryTasks {
    fn component(&self) -> Option<Component> {
        Some(TaskQueue::new(vec![
            wire::QueueGroupDto::new().label("Today").items(vec![
                wire::QueueItemDto::new().id("1").title("Frame the print").selected(true),
                wire::QueueItemDto::new().id("2").title("Check lighting"),
            ])
        ]).into())
    }
}
