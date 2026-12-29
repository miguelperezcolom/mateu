// Show company fields and enable the gift message only when needed.
use mateu::prelude::*;

#[ui("/shipping", title = "Shipping",
    rule("true", "SetDataValue", field_name = "giftMessage", field_attribute = "disabled", expression = "!state.giftWrap"),
    rule("true", "SetDataValue", field_name = "vatNumber", field_attribute = "required", expression = "!!state.company")
)]
#[derive(Default)]
pub struct ShippingForm {
    company: bool,
    #[field(hidden = "!state.company")] company_name: String,
    #[field(hidden = "!state.company")] vat_number: String,
    gift_wrap: bool,
    gift_message: String,
}
