// Issue an invoice for the selected billing account.
use mateu::prelude::*;
#[ui("/component-adapters", title = "Billing")]
pub struct BillingPage {
    number: String,
    customer: String,
    lines: i64,
    total: f64,
}

impl Default for BillingPage {
    fn default() -> Self {
        Self { number: "INV-2026-0042".into(), customer: "Bodegas Riojanas S.A.".into(), lines: 12, total: 1450.75 }
    }
}

impl Page for BillingPage {
    fn component(&self) -> Option<Component> {
        Some(VerticalLayout::new(parts![
            Text::new("ACC-7781 · Bodegas Riojanas"),
            FormField::new("number").label("Number"),
            FormField::new("customer").label("Customer"),
            FormField::new("lines").label("Lines").data_type("integer"),
            FormField::new("total").label("Total (€)").data_type("number"),
            Button::new("Issue invoice", "issue")
        ]).into())
    }
}

#[actions]
impl BillingPage {
    #[action] fn issue(&self) -> Message {
        Message::success(format!("Issued {} to {} · {} lines · {}", self.number, self.customer, self.lines, self.total))
    }
}
