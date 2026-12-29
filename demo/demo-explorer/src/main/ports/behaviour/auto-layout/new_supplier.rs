// The required fields stay visible when the optional fields collapse.
use mateu::prelude::*;

#[ui("/new-supplier", title = "New supplier", auto_layout)]
#[derive(Default)]
pub struct NewSupplierForm {
    #[field(required)] name: String,
    #[field(required)] email: String,
    #[field(required)] phone: String,
    #[field(multiline)] delivery_notes: String,
    #[field(multiline)] billing_notes: String,
    #[field(multiline)] internal_notes: String,
    #[field(multiline)] certifications: String,
    website: String,
}
