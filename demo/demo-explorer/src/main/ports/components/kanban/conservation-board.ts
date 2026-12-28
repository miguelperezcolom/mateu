// The TypeScript twin (@mateu-io/server): the board is the view's component tree; where each card
// lives is a field (the view's state: plain values only travel), and a move runs the method named by moveActionId.
import { action, type ActionRequest, type ComponentProps, fluent, Message, ui } from "@mateu-io/server";

// the TypeScript server has no Kanban class: `fluent` declares one for the wire's Kanban
const Kanban = fluent<ComponentProps & { columns?: unknown[]; moveActionId?: string }>("Kanban");

const TASKS = [
  { id: "t1", title: "Reframe", artwork: "The Starry Night", priority: "high" },
  { id: "t2", title: "Clean varnish", artwork: "Girl with a Pearl Earring", priority: "normal" },
  { id: "t3", title: "Condition report", artwork: "The Night Watch", priority: "normal" },
  { id: "t4", title: "Humidity check", artwork: "Water Lilies", priority: "low" },
  { id: "t5", title: "Photograph", artwork: "The Kiss", priority: "normal" },
];
type CardId = "t1" | "t2" | "t3" | "t4" | "t5";
const titleOf = (id: string) => TASKS.find((t) => t.id === id)?.title ?? id;

@ui("conservation-board")
export class ConservationBoard {
  // card id → column id: a component view keeps its plain (text, number, boolean) fields only
  t1 = "todo"; t2 = "todo"; t3 = "doing"; t4 = "done"; t5 = "doing";

  component() {
    const column = (id: string, title: string, color: string) => ({
      id, title, color,
      cards: TASKS.filter((t) => this[t.id as CardId] === id).map((t) => ({
        id: t.id, title: t.title, description: t.artwork, badge: t.priority,
        color: t.priority === "high" ? "#dc2626" : undefined, actionId: "openTask",
      })),
    });
    return new Kanban({
      moveActionId: "moveTask",
      columns: [column("todo", "To do", "#64748b"), column("doing", "In progress", "#2563eb"), column("done", "Done", "#16a34a")],
    });
  }

  @action()
  moveTask(request: ActionRequest) {
    const { _cardId, _toColumnId } = request.parameters as Record<string, string>;
    this[_cardId as CardId] = _toColumnId!;
    return [this, Message.success(`${titleOf(_cardId!)} → ${_toColumnId}`)];
  }

  @action()
  openTask(request: ActionRequest) {
    const card = request.parameters["_clickedCard"] as { id: string };
    return new Message(`Opened ${titleOf(card.id)}`);
  }
}
