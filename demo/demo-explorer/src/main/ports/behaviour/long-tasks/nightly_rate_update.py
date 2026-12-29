# Run five steps and report completion.
from time import sleep
from mateu_ui.uidl import LongTask, button, title, ui
from mateu_ui.uidl.progress import LongTaskRun


@ui("long-tasks")
@title("Nightly rate update")
class NightlyRateUpdate:
    @button("Update 5 rate plans")
    def update(self) -> LongTaskRun:
        def steps(progress):
            for i in range(1, 6):
                sleep(600 / 1000)
                yield progress.step(f"Rate plan {i} of 5", done=i, total=5)

        return (LongTask.create("Updating rate plans").with_progress_bar()
                .done("Rates updated", "All 5 rate plans were recalculated").run(steps))
