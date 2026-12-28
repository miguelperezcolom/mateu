// One button navigates and another announces a change.
use mateu::prelude::*;

#[ui("/commands", title = "Commands")]
#[derive(Default)]
pub struct CommandsPanel {}

#[actions]
impl CommandsPanel {
    #[button(label = "navigateTo")]
    fn navigate(&self) -> UiCommand { UiCommand::navigate_to("/behaviour/forms/rules") }

    #[button(label = "Announce")]
    fn announce(&self) -> Vec<UiCommand> {
        vec![UiCommand::announce("Three new arrivals"), UiCommand::announce_assertive("Room 214 is not ready")]
    }
}
