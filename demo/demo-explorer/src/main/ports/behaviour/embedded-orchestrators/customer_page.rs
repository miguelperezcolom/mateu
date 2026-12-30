// Edit the shipping address independently of the read-only customer details.
use mateu::prelude::*;
use std::sync::{LazyLock, Mutex};

#[model]
#[derive(Clone)]
pub struct Address { street: String, city: String, postal_code: String }

impl Default for Address {
    fn default() -> Self {
        Self { street: "1 Navy Yard".into(), city: "Arlington".into(), postal_code: "22202".into() }
    }
}

static STORED: LazyLock<Mutex<Address>> = LazyLock::new(Mutex::default);

#[ui("/x/behaviour/embedded-orchestrators/address")]
#[derive(Default)]
pub struct ShippingAddressView;

impl EditableView for ShippingAddressView {
    type Record = Address;
    async fn load(&self, _: &RequestContext) -> Result<Address, ActionError> {
        Ok(STORED.lock().unwrap().clone())
    }
    async fn save(&self, address: Address, _: &RequestContext) -> Result<(), ActionError> {
        *STORED.lock().unwrap() = address;
        Ok(())
    }
}

#[ui("/embedded-orchestrators", title = "Customer")]
pub struct CustomerPage {
    #[field(section = "Customer", plain_text)] name: String,
    #[field(plain_text)] customer_since: String,
    #[field(section = "Shipping address", inline)] address: ShippingAddressView,
}

impl Default for CustomerPage {
    fn default() -> Self {
        Self { name: "Grace Hopper".into(), customer_since: "2019".into(), address: ShippingAddressView }
    }
}
