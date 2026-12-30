// Warn after ten seconds and sign out after one idle minute.
use mateu::prelude::*;

#[ui("/desk", title = "Leave the mouse and keyboard alone for 10 seconds", read_only)]
pub struct Desk { hint: String }

impl Default for Desk {
    fn default() -> Self {
        Self { hint: "A warning dialog appears and counts down; press 'Stay signed in' to keep going.".into() }
    }
}

#[ui("/idle-session", app("Idle session demo", idle_timeout_minutes = 1.0, idle_warning_seconds = 50,
    idle_sign_out_url = "/behaviour/app/idle-session?signedOut=true"))]
#[derive(Default)]
pub struct IdleDemoApp {}

#[actions]
impl IdleDemoApp {
    #[menu_item("Desk", view = Desk)]
    fn desk(&self) {}
}
