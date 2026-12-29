# Compare a slow save, a retried read and a timed-out write.
from typing import Annotated
import time
from itertools import count
from mateu_ui.uidl import Help, Message, MessageVariant, action_options, button, title, ui


saves, reads = count(1), count(1)


@ui("slow-actions")
@title("A slow, unreliable backend")
class SlowActions:
    delay_seconds: Annotated[int, Help("How long 'Slow save' takes on the server")] = 3

    @button("Slow save")
    def slow_save(self) -> Message:
        time.sleep(max(0, min(self.delay_seconds, 30)))
        return Message(f"Saved — the server received {next(saves)} save(s) so far", MessageVariant.SUCCESS)

    @button("Flaky read")
    @action_options(timeout_millis=1500, idempotent=True)
    def flaky_read(self) -> Message:
        call = next(reads)
        if call % 2:
            time.sleep(4)
        return Message(f"Read OK on server call #{call} (the timed-out attempt was retried)", MessageVariant.SUCCESS)

    @button("Write that times out")
    @action_options(timeout_millis=1500)
    def write_that_times_out(self) -> Message:
        time.sleep(4)
        return Message("Finally saved", MessageVariant.SUCCESS)
