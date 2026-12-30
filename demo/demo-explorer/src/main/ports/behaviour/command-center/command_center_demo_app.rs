// Open the command center and jump to Rooms with RMS.
use mateu::prelude::*;

#[ui("/rooms", title = "Rooms", read_only)]
pub struct Rooms { hint: String }
impl Default for Rooms {
    fn default() -> Self { Self { hint: "Open the command center with the round button at the bottom right.".into() } }
}

#[ui("/guests", title = "Guests", read_only)]
pub struct Guests { hint: String }
impl Default for Guests {
    fn default() -> Self { Self { hint: "Reached through the command center.".into() } }
}

#[ui("/command-center", app("Command center demo", command_center = true))]
#[derive(Default)]
pub struct CommandCenterDemoApp;

impl AppPage for CommandCenterDemoApp {
    fn shell(&self) -> Option<AppShell> {
        Some(AppShell {
            menu: vec![MenuEntry::new("Rooms", "/rooms"), MenuEntry::new("Guests", "/guests")],
            wire: wire::AppDto::new().title("Command center demo").command_center_enabled(true)
                .shortcuts(vec![
                    wire::AppShortcutDto::new().route("/rooms").label("Rooms").code("RMS"),
                ]),
            ..AppShell::default()
        })
    }
    fn has_global_search(&self) -> bool { true }
}
