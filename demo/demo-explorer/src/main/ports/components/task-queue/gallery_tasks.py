# The selected task belongs to the Today group.
from mateu_ui.uidl import ComponentTreeSupplier, ui
from mateu_ui.uidl.components import TaskQueue, QueueGroup, QueueItem


@ui("gallery-tasks")
class GalleryTasks(ComponentTreeSupplier):
    def component(self):
        return TaskQueue(
            groups=(QueueGroup(label="Today", items=(
                QueueItem(id="1", title="Frame the print", selected=True),
                QueueItem(id="2", title="Check lighting"),
            )),),
        )
