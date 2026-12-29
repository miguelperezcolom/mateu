// Navigate with Alt+1 and Alt+2 and sync with Alt+S.
use mateu::prelude::*;

#[ui("/arrivals", title = "Arrivals", read_only)]
pub struct Arrivals { hint: String }
impl Default for Arrivals {
    fn default() -> Self { Self { hint: "Alt+2 → Departures, Alt+S → sync, ? → the list of shortcuts.".into() } }
}

#[ui("/departures", title = "Departures", read_only)]
pub struct Departures { hint: String }
impl Default for Departures {
    fn default() -> Self { Self { hint: "Alt+1 → Arrivals.".into() } }
}

#[ui("/app-shortcuts", app("App shortcuts demo", command_center = true))]
#[derive(Default)]
pub struct ShortcutsDemoApp;

impl AppPage for ShortcutsDemoApp {
    fn shell(&self) -> Option<AppShell> {
        Some(AppShell {
            menu: vec![MenuEntry::new("Arrivals", "/arrivals"), MenuEntry::new("Departures", "/departures")],
            wire: wire::AppDto::new().title("App shortcuts demo").command_center_enabled(true)
                .shortcuts(vec![
                    wire::AppShortcutDto::new().key("alt+1").route("/arrivals").label("Arrivals").code("ARR"),
                    wire::AppShortcutDto::new().key("alt+2").route("/departures").label("Departures").code("DEP"),
                    wire::AppShortcutDto::new().key("alt+s").action_id("syncNow").label("Sync now").code("SYNC"),
                ]),
            ..AppShell::default()
        })
    }
}

#[actions]
impl ShortcutsDemoApp {
    #[action] fn sync_now(&self) -> Message { Message::success("Synced (Alt+S)") }
}
