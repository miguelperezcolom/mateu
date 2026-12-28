// Each task belongs to one due-date group.
use mateu::prelude::*;

const TASKS: [(&str, &str, &str, &str, &str, &str); 5] = [
    ("T-1", "Check the humidity log — gallery 4", "Room 4", "Today", "overdue", "high"),
    ("T-2", "Condition report before the loan", "Water Lilies", "Today", "today", "high"),
    ("T-3", "Re-frame the Dürer print", "Melencolia I", "This week", "in 2 days", ""),
    ("T-4", "Clean the bronze casts", "Sculpture hall", "This week", "in 4 days", "medium"),
    ("T-5", "Order archival boxes", "Photography store", "Later", "in 3 weeks", "low"),
];

#[ui("/todo-list")]
#[derive(Default)]
pub struct ConservationTasks {}

impl Page for ConservationTasks {
    fn component(&self) -> Option<Component> {
        let groups = ["Today", "This week", "Later"].map(|group| {
            let items: Vec<_> = TASKS.iter().filter(|t| t.3 == group).map(|t| {
                let badges = [t.4, t.5].into_iter().filter(|s| !s.is_empty())
                    .map(|s| wire::ChipDto::new().label(s)).collect::<Vec<_>>();
                wire::QueueItemDto::new().id(t.0).title(t.1).caption(t.2).badges(badges)
            }).collect();
            wire::QueueGroupDto::new().label(format!("{} ({})", group, items.len())).items(items)
        });
        Some(TaskQueue::new(groups.to_vec()).action_id("openTodoItem").into())
    }
}

#[actions]
impl ConservationTasks {
    #[action]
    fn open_todo_item(&self, params: Parameters) -> Option<Message> {
        TASKS.iter().find(|t| params.0["_item"] == t.0)
            .map(|t| Message::success(format!("Opening “{}”", t.1)))
    }
}
