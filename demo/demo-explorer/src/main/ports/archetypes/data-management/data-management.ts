// The loan table and timeline share four records.
import { DataManagement, fluent, Gantt, Text, ui } from "@mateu-io/server";

const Markdown = fluent<{ markdown: string }>("Markdown");
const loans: [string, string, string, string, string, number][] = [
  ["l1", "Water Lilies", "SMK", "2026-09-01", "2027-01-15", 60],
  ["l2", "The Great Wave", "British Museum", "2026-10-10", "2027-03-30", 25],
  ["l3", "Melencolia I", "Albertina", "2026-11-01", "2027-02-10", 10],
  ["l4", "Self-Portrait", "Van Gogh Museum", "2026-12-01", "2027-06-01", 0],
];

@ui("data-management")
export class LoanPlan extends DataManagement {
  override gridLabel() { return "Table"; }
  override ganttLabel() { return "Timeline"; }
  gridView() {
    const rows = loans.map(l => "| " + l.slice(1, 5).join(" | ") + " |").join("\n");
    return new Markdown({ markdown: "| Artwork | Borrower | Leaves | Returns |\n|---|---|---|---|\n" + rows });
  }
  ganttView() {
    return new Gantt({ tasks: loans.map(([id, work, borrower, start, end, progress]) =>
      ({ id, title: work + " → " + borrower, start, end, progress })) });
  }
  override endPanel() {
    return { id: "summary", title: "Summary", size: "18rem", open: true,
      content: new Text({ text: "4 loans out · 2 return before March." }) };
  }
  override bottomPanel() {
    return { id: "log", title: "Activity", size: "8rem", open: false,
      content: new Text({ text: "09:12 Ana extended “Water Lilies” to 15 January." }) };
  }
}
