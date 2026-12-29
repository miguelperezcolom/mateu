// The menu links to two visualisation entries in the Explorer.
use mateu::prelude::*;

#[ui("/explorer-menu")]
#[derive(Default)]
pub struct ExplorerMenu {}

impl Page for ExplorerMenu {
    fn component(&self) -> Option<Component> {
        let link = |label: &str, path: &str| {
            wire::MenuOptionDto::new().label(label).path(path).route(path).visible(true)
        };
        Some(MenuBar::new(vec![
            link("Calendar", "/components/visualisation/calendar"),
            link("Gantt", "/components/visualisation/gantt"),
        ]).into())
    }
}
