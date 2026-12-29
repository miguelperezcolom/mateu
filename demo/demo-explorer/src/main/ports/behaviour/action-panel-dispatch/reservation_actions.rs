// Pass a different parameter to the same action for each menu item.
use mateu::prelude::*;

#[ui("/reservation-actions", title = "Reservation ABC123")]
#[derive(Default)]
pub struct ReservationActions;

impl Page for ReservationActions {
    fn component(&self) -> Option<Component> {
        let item = |label: &str, what: &str| wire::ActionPanelItemDto::new().label(label)
            .action_id("act").parameters(std::collections::BTreeMap::from([("what".into(), serde_json::json!(what))]));
        Some(ActionPanel::new(vec![
            wire::ActionPanelCategoryDto::new().title("Stay").actions(vec![
                item("Change dates", "change dates"),
                item("Upgrade room", "upgrade the room").populated(true),
            ]),
            wire::ActionPanelCategoryDto::new().title("Billing").actions(vec![
                item("Open folios", "open the folios").count(3),
            ]),
        ]).label("I want to…").shortcut("ctrl+i").into())
    }
}

#[actions]
impl ReservationActions {
    #[action]
    fn act(&self, p: Parameters) -> Message {
        let what = p.0.get("what").and_then(|v| v.as_str()).unwrap_or_default();
        Message::new(format!("You chose to {what}"))
    }
}
