# The Python twin (mateu-ui): the board is the view's component tree; where each card lives is a
# field (the view's state), and a move runs the method named by move_action_id.
from mateu_ui.core import RunActionRq
from mateu_ui.uidl import ComponentTreeSupplier, Message, action, ui
from mateu_ui.uidl import components as fluent

TASKS = (
    ("t1", "Reframe", "The Starry Night", "high"),
    ("t2", "Clean varnish", "Girl with a Pearl Earring", "normal"),
    ("t3", "Condition report", "The Night Watch", "normal"),
    ("t4", "Humidity check", "Water Lilies", "low"),
    ("t5", "Photograph", "The Kiss", "normal"),
)
TITLES = {task_id: title for task_id, title, _, _ in TASKS}


@ui("conservation-board")
class ConservationBoard(ComponentTreeSupplier):
    # card id → column id: a component view keeps its plain (text, number, boolean) fields only
    t1: str = "todo"
    t2: str = "todo"
    t3: str = "doing"
    t4: str = "done"
    t5: str = "doing"

    def component(self):
        return fluent.Kanban(
            move_action_id="moveTask",
            columns=(
                self.column("todo", "To do", "#64748b"),
                self.column("doing", "In progress", "#2563eb"),
                self.column("done", "Done", "#16a34a"),
            ),
        )

    def column(self, column_id, title, color):
        cards = tuple(
            fluent.KanbanCard(id=i, title=t, description=artwork, badge=priority,
                              color="#dc2626" if priority == "high" else None, action_id="openTask")
            for i, t, artwork, priority in TASKS
            if getattr(self, i) == column_id
        )
        return fluent.KanbanColumn(id=column_id, title=title, color=color, cards=cards)

    @action
    def move_task(self, request: RunActionRq):
        p = request.parameters or {}
        setattr(self, p["_cardId"], p["_toColumnId"])
        return [self, Message.success(f"{TITLES[p['_cardId']]} → {p['_toColumnId']}")]

    @action
    def open_task(self, request: RunActionRq) -> Message:
        return Message(f"Opened {TITLES[request.parameters['_clickedCard']['id']]}")
