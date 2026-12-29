// Apply the labels, formatting and action shortcut used by the order summary.
use mateu::prelude::*;

#[ui("/order-summary", title = "Order summary")]
pub struct OrderSummary {
    #[field(required)] reference: String,
    #[field(money, label("Total amount"), help("Taxes included"))] total: f64,
}

impl Default for OrderSummary {
    fn default() -> Self {
        Self {
            reference: "ORD-0042".into(),
            total: 1499.9,
        }
    }
}

#[actions]
impl OrderSummary {
    #[toolbar("Save")]
    #[action]
    #[shortcut("ctrl+alt+s")]
    fn save(&self) -> Message { Message::success(format!("Saved {} for {}", self.reference, self.total)) }
}
