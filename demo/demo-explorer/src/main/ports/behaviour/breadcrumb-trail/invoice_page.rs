// Build the last breadcrumb from the invoice number and guest.
use mateu::prelude::*;
#[ui("/x/behaviour/breadcrumbs/invoices/:id", read_only)]
pub struct InvoicePage { id: String, guest: String, total: String }

impl Default for InvoicePage {
    fn default() -> Self {
        Self { id: String::new(), guest: "Ada Lovelace".into(), total: "€ 1,240".into() }
    }
}

impl Page for InvoicePage {
    fn title(&self) -> Option<String> { Some(format!("Invoice {}", self.id)) }

    fn breadcrumbs(&self) -> Option<Vec<(String, String)>> {
        Some(vec![
            ("Behaviour".into(), "/behaviour/overview".into()),
            ("Breadcrumbs".into(), "/behaviour/navigation/breadcrumb-trail".into()),
            (format!("Invoice {} · {}", self.id, self.guest), String::new()),
        ])
    }
}
