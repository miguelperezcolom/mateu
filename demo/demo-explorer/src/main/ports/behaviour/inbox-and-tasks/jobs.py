# Run five steps and report completion.
from time import sleep
from mateu_ui.uidl import LongTask, button, title, ui
from mateu_ui.uidl.progress import LongTaskRun


@ui("inbox-and-tasks")
@title("Jobs")
class Jobs:
    @button("Rebuild index")
    def rebuild_index(self) -> LongTaskRun:
        def steps(progress):
            for i in range(1, 6):
                sleep(700 / 1000)
                yield progress.step(f"Shard {i} of 5", done=i, total=5)

        return (LongTask.create("Rebuilding the search index…").with_progress_bar()
                .done("Done", "The index was rebuilt").run(steps))
