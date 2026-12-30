// Selecting a bar opens the dates and progress for that task.
use mateu::prelude::*;

const TASKS: [(&str, &str, &str, &str, i32, &str); 4] = [
    ("t1", "Research & loans", "2026-09-01", "2026-10-15", 100, ""),
    ("t2", "Catalogue", "2026-10-01", "2026-11-30", 70, ""),
    ("t3", "Gallery build", "2026-11-15", "2026-12-20", 30, "#2c6e8f"),
    ("t4", "Installation", "2026-12-15", "2027-01-10", 0, "#7b3f8c"),
];

#[ui("/gantt-page")]
#[derive(Default)]
pub struct ExhibitionSchedule {}

impl Page for ExhibitionSchedule {
    fn component(&self) -> Option<Component> {
        let tasks = TASKS.map(|(id, title, start, end, progress, color)| {
            let task = wire::GanttTaskDto::new().id(id).title(title)
                .start(start).end(end).progress(progress as f64);
            if color.is_empty() { task } else { task.color(color) }
        });
        Some(VerticalLayout::new(parts![
            Text::new("Exhibition schedule"),
            Gantt::new(tasks.to_vec()).on_task_selection_action_id("selectGanttTask"),
            Text::new("Impressions of light · opens 12 January 2027 · click a bar for its details."),
        ]).into())
    }
}

#[actions]
impl ExhibitionSchedule {
    #[action]
    fn select_gantt_task(&self, params: Parameters) -> Option<Drawer> {
        let task = TASKS.iter().find(|t| params.0["_clickedTaskId"] == t.0)?;
        let (_, title, start, end, progress, _) = *task;
        Some(Drawer::new(title, Text::new(format!("{title}: {start} → {end} · {progress}% done"))))
    }
}
