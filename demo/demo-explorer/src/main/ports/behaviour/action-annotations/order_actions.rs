// Expose two toolbar actions and two form buttons with one shortcut.
use mateu::prelude::*;

#[ui("/order-actions", title = "Order 1042")]
pub struct OrderActions {
    customer: String,
}

impl Default for OrderActions {
    fn default() -> Self {
        Self {
            customer: "Acme".into(),
        }
    }
}

#[actions]
impl OrderActions {
    #[toolbar]
    fn refresh(&self) -> Message { Message::new("Refreshed from the toolbar") }

    #[toolbar("Ship order", button_style = "primary")]
    fn ship(&self) -> Message { Message::new("Shipped") }

    #[button]
    fn print_invoice(&self) -> Message { Message::new("Invoice printed (a form button)") }

    #[button]
    #[shortcut = "ctrl+alt+r"]
    fn recalculate(&self) -> Message { Message::new("Recalculated") }
}
