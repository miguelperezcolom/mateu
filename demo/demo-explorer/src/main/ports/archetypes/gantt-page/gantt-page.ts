// Selecting a bar opens the dates and progress for that task.
import { GanttPage, type GanttTask, Text, title, ui } from "@mateu-io/server";

@ui("gantt-page")
@title("Exhibition schedule")
export class ExhibitionSchedule extends GanttPage {
  tasks(): GanttTask[] {
    return [
      { id: "t1", title: "Research & loans", start: "2026-09-01", end: "2026-10-15", progress: 100 },
      { id: "t2", title: "Catalogue", start: "2026-10-01", end: "2026-11-30", progress: 70 },
      { id: "t3", title: "Gallery build", start: "2026-11-15", end: "2026-12-20", progress: 30, color: "#2c6e8f" },
      { id: "t4", title: "Installation", start: "2026-12-15", end: "2027-01-10", progress: 0, color: "#7b3f8c" },
    ];
  }
  override detail() {
    return new Text({ text: "Impressions of light · opens 12 January 2027 · click a bar for its details." });
  }
  override taskDetail(task: GanttTask) {
    return new Text({ text: `${task.title}: ${task.start} → ${task.end} · ${task.progress}% done` });
  }
}
