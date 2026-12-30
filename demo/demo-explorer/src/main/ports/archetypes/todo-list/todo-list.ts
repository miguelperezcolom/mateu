// Each task belongs to one due-date group.
import { Message, TodoList, ui } from "@mateu-io/server";

type Task = [string, string, string, string, string, string];
const tasks: Task[] = [
  ["T-1", "Check the humidity log — gallery 4", "Room 4", "Today", "overdue", "high"],
  ["T-2", "Condition report before the loan", "Water Lilies", "Today", "today", "high"],
  ["T-3", "Re-frame the Dürer print", "Melencolia I", "This week", "in 2 days", ""],
  ["T-4", "Clean the bronze casts", "Sculpture hall", "This week", "in 4 days", "medium"],
  ["T-5", "Order archival boxes", "Photography store", "Later", "in 3 weeks", "low"],
];

@ui("todo-list")
export class ConservationTasks extends TodoList<Task> {
  rows() { return tasks; }
  idOf(task: Task) { return task[0]; }
  titleOf(task: Task) { return task[1]; }
  override captionOf(task: Task) { return task[2]; }
  groupOf(task: Task) { return task[3]; }
  override groupOrder() { return ["Today", "This week", "Later"]; }
  override badgesOf(task: Task) {
    return task.slice(4).filter(Boolean).map(label => ({ label }));
  }
  actionOn(task: Task) { return Message.success(`Opening “${task[1]}”`); }
}
