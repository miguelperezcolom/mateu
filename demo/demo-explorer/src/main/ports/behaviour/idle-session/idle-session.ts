// Warn after ten seconds and sign out after one idle minute.
import { app, menuItem, ui, title, readOnly } from "@mateu-io/server";

@ui("/desk")
@title("Leave the mouse and keyboard alone for 10 seconds")
@readOnly()
export class Desk {
  hint = "A warning dialog appears and counts down; press 'Stay signed in' to keep going.";
}

@ui("/idle-session")
@app("Idle session demo", { idleTimeoutMinutes: 1, idleWarningSeconds: 50,
  idleSignOutUrl: "/behaviour/app/idle-session?signedOut=true" })
export class IdleDemoApp {
  @menuItem({ label: "Desk", view: Desk })
  desk(): void {}
}
