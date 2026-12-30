// Use one column for six contact fields.
use mateu::prelude::*;

#[ui("/dense-form", title = "Dense form — labels aside", form_layout(columns = 1))]
#[derive(Default)]
pub struct DenseForm {
    name: String,
    email: String,
    phone: String,
    company: String,
    city: String,
    country: String,
}
