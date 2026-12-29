# Save once after 800 ms of inactivity and show the latest character count.
from datetime import datetime, timezone
from typing import Annotated
from mateu_ui.uidl import ReadOnly, Stereotype, auto_save, title, ui


@ui("notes-draft")
@title("Notes")
@auto_save(debounce_millis=800)
class NotesDraft:
    notes: Annotated[str, Stereotype("textarea")] = ""
    last_saved: Annotated[str, ReadOnly()] = "never"
    saves: Annotated[int, ReadOnly()] = 0

    def save(self):
        self.saves += 1
        time = datetime.now(timezone.utc).strftime("%H:%M:%S")
        count = len(self.notes.encode("utf-16-le")) // 2
        self.last_saved = f"{time} ({count} chars)"
        return self
