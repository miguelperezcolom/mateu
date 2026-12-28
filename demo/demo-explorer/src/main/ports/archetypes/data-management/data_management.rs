// The loan table and timeline share four records.
use mateu::prelude::*;

const LOANS: [(&str, &str, &str, &str, &str, f64); 4] = [
    ("l1", "Water Lilies", "SMK", "2026-09-01", "2027-01-15", 60.0),
    ("l2", "The Great Wave", "British Museum", "2026-10-10", "2027-03-30", 25.0),
    ("l3", "Melencolia I", "Albertina", "2026-11-01", "2027-02-10", 10.0),
    ("l4", "Self-Portrait", "Van Gogh Museum", "2026-12-01", "2027-06-01", 0.0),
];

#[ui("/data-management")]
#[derive(Default)]
pub struct LoanPlan {}

impl Page for LoanPlan {
    fn component(&self) -> Option<Component> {
        let mut rows = "| Artwork | Borrower | Leaves | Returns |\n|---|---|---|---|\n".to_string();
        let tasks = LOANS.map(|(id, work, who, start, end, progress)| {
            rows.push_str(&format!("| {work} | {who} | {start} | {end} |\n"));
            wire::GanttTaskDto::new().id(id).title(format!("{work} → {who}"))
                .start(start).end(end).progress(progress)
        });
        let table = wire::MarkdownDto::new().markdown(rows);
        Some(VerticalLayout::new(parts![
            TabLayout::new(parts![
                Tab::new("Table", parts![table]),
                Tab::new("Timeline", parts![Gantt::new(tasks.to_vec())]),
            ]),
            Card::new(Text::new("4 loans out · 2 return before March.")).title(Text::new("Summary")),
            Card::new(Text::new("09:12 Ana extended “Water Lilies” to 15 January.")).title(Text::new("Activity")),
        ]).into())
    }
}
