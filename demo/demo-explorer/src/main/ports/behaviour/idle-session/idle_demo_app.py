# Warn after ten seconds and sign out after one idle minute.
from mateu_ui.uidl import app, menu_item, ui, title, read_only


@ui("/desk")
@title("Leave the mouse and keyboard alone for 10 seconds")
@read_only
class Desk:
    hint: str = "A warning dialog appears and counts down; press 'Stay signed in' to keep going."


@ui("/idle-session")
@app("Idle session demo", idle_timeout_minutes=1, idle_warning_seconds=50,
     idle_sign_out_url="/behaviour/app/idle-session?signedOut=true")
class IdleDemoApp:
    @menu_item("Desk")
    def desk(self) -> Desk:
        return Desk()
