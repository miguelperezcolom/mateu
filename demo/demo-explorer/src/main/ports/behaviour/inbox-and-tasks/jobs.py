# Share a demo inbox between the index and export jobs.
from threading import Timer
from time import sleep, strftime
from uuid import uuid4
from mateu_ui.uidl import AppNotification, LongTask, Message, NotificationsSupplier, action_options, app, button, menu_item, title, ui
from mateu_ui.uidl.progress import LongTaskRun


inbox = [AppNotification("welcome", "Welcome", "This is the demo inbox", None, True, "now")]


def notify(title, text):
    inbox.insert(0, AppNotification(str(uuid4()), title, text, None, True, strftime("%H:%M:%S")))


@ui("inbox-and-tasks")
@title("Jobs")
class Jobs:
    @button("Rebuild index")
    def rebuild_index(self) -> LongTaskRun:
        def steps(progress):
            for i in range(1, 6):
                sleep(700 / 1000)
                yield progress.step(f"Shard {i} of 5", done=i, total=5)
            notify("Index rebuilt", "5 shards")

        return (LongTask.create("Rebuilding the search index…").with_progress_bar()
                .done("Done", "The index was rebuilt").run(steps))

    @button("Export in the background")
    @action_options(background=True)
    def export_in_the_background(self):
        Timer(3, notify, args=("Export ready", "Your export finished in the background")).start()
        return Message("Export started — you will find it in the inbox (the bell) in a few seconds")


@app("Inbox demo")
class InboxDemoApp(NotificationsSupplier):
    @menu_item("Jobs")
    def jobs(self) -> Jobs:
        return Jobs()

    def notifications(self, request):
        return list(inbox)

    def mark_notifications_read(self, ids, request):
        for item in inbox:
            if "all" in ids or item.id in ids:
                item.unread = False
