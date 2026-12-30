// Ask for an address only for home delivery.
use mateu::prelude::*;

#[derive(Choices, Clone, Debug)]
enum DeliveryMethod { PickupInStore, HomeDelivery }

#[ui("/branching", title = "Delivery", wizard(progress = "bar"))]
pub struct DeliveryWizard {
    #[field(step = 1, required)] method: DeliveryMethod,
    #[field(step = 2, required)] street: String,
    #[field(step = 2, required)] city: String,
    #[field(step = 3)] notes: String,
    #[field(step = 4, plain_text)] message: String,
}

impl Default for DeliveryWizard {
    fn default() -> Self {
        Self {
            method: DeliveryMethod::PickupInStore,
            street: "".into(),
            city: "".into(),
            notes: "".into(),
            message: "".into(),
        }
    }
}

impl Wizard for DeliveryWizard {
    fn step_title(&self, n: i64) -> Option<String> {
        Some(["How", "Address", "Confirm", "Done"][(n - 1) as usize].into())
    }
    fn step_applies(&self, n: i64) -> bool {
        n != 2 || matches!(self.method, DeliveryMethod::HomeDelivery)
    }
}

#[actions]
impl DeliveryWizard {
    #[wizard_completion("Place order")]
    fn place_order(&mut self) {
        self.message = if matches!(self.method, DeliveryMethod::HomeDelivery) {
            format!("Order placed — shipping to {}, {}.", self.street, self.city)
        } else { "Order placed — pick it up in store.".into() };
    }
}
