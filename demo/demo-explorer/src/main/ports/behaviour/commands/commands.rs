// One button navigates and another announces a change.
use mateu::prelude::*;

#[ui("/commands", title = "Commands")]
pub struct CommandsPanel {
    window_title: String,
}

impl Default for CommandsPanel {
    fn default() -> Self {
        Self { window_title: "Renamed by an action".into() }
    }
}

#[actions]
impl CommandsPanel {
    #[button("Return a URI")]
    fn go_to_validation(&self) -> UiCommand { UiCommand::navigate_to("/behaviour/forms/validation") }

    #[button("Set window title")]
    fn rename(&self) -> UiCommand { UiCommand::set_window_title(self.window_title.clone()) }

    #[button(label = "navigateTo")]
    fn navigate(&self) -> UiCommand { UiCommand::navigate_to("/behaviour/forms/rules") }

    #[button(label = "Announce")]
    fn announce(&self) -> Vec<UiCommand> {
        vec![UiCommand::announce("Three new arrivals"), UiCommand::announce_assertive("Room 214 is not ready")]
    }
}
