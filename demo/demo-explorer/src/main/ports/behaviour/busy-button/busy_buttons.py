# The Python twin (mateu-ui): the busy label is one of the @action_options knobs, composed with @button.
import time

from mateu_ui.uidl import Message, action_options, button, title, ui


@ui("busy-buttons")
@title("Busy buttons")
class BusyButtons:
    delay_seconds: int = 3
    notes: str = ""

    @button("Save")
    @action_options(busy_label="Saving…")
    def save(self) -> Message:
        time.sleep(self.delay_seconds)
        return Message("Saved")

    # no busy label: the button keeps its own label beside the spinner
    @button("Publish")
    def publish(self) -> Message:
        time.sleep(self.delay_seconds)
        return Message("Published")

    @button("Ping")
    def ping(self) -> Message:
        return Message("Pong — the screen stayed usable")
