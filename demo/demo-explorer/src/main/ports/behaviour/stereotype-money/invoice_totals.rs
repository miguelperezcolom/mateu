// Only the subtotal is editable.
use mateu::prelude::*;

#[ui("/invoice", title = "Invoice")]
pub struct InvoiceTotals {
    #[field(money)] subtotal: f64,
    #[field(money, plain_text)] credit_limit: i64,
}

impl Default for InvoiceTotals {
    fn default() -> Self {
        Self {
            subtotal: 12450.5,
            credit_limit: 250000,
        }
    }
}

#[actions]
impl InvoiceTotals {
    #[button]
    fn show(&self) -> Message {
        Message::new(format!("Subtotal (as the server sees it): {}", self.subtotal))
    }
}
