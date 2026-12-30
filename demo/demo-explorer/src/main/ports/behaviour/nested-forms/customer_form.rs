// Save the whole customer or clear and validate the inline billing address.
use mateu::prelude::*;
#[model]
pub struct Contact { email: String, phone: String }

impl Default for Contact {
    fn default() -> Self { Self { email: "ada@example.com".into(), phone: "+34 600 000 000".into() } }
}

#[model]
pub struct Address { street: String, city: String }

impl Default for Address {
    fn default() -> Self { Self { street: "1 Analytical St.".into(), city: "London".into() } }
}

#[actions]
impl Address {
    #[toolbar] fn validate(&self) -> Message { Message::success(format!("Address of {} validated", self.city)) }
    #[button] fn clear(&mut self) { self.street.clear(); self.city.clear(); }
}

#[ui("/nested-forms", title = "Customer")]
pub struct CustomerForm {
    #[field(section = "Customer")] name: String,
    contact: Contact,
    #[field(section = "Billing address", inline)] billing: Address,
}

impl Default for CustomerForm {
    fn default() -> Self {
        Self { name: "Ada Lovelace".into(), contact: Contact::default(), billing: Address::default() }
    }
}

#[actions]
impl CustomerForm {
    #[button] fn save(&self) -> Message {
        Message::success(format!("{} · {} · {}", self.name, self.contact.email, self.billing.city))
    }
}
