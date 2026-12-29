// Submit an incomplete shipment to focus the first rejected field.
use mateu::prelude::*;

#[ui("/shipping-errors", title = "Shipping")]
pub struct ShippingForm {
    company: String,
    #[field(required)] recipient: String,
    #[field(required, pattern("^[^@ ]+@[^@ ]+[.][^@ ]+$"))] email: String,
    #[field(required)] city: String,
}

impl Default for ShippingForm {
    fn default() -> Self {
        Self {
            company: "Acme".into(),
            recipient: "".into(),
            email: "".into(),
            city: "".into(),
        }
    }
}

#[actions]
impl ShippingForm {
    #[button("Ship")]
    fn ship(&self) -> Message {
        Message::success(format!("Shipping to {} in {}", self.recipient, self.city))
    }
}
