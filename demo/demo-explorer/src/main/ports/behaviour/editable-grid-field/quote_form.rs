// Edit the line items and recalculate the quote total.
use mateu::prelude::*;
#[model]
#[derive(Default, Clone)]
pub struct Line { concept: String, quantity: i64, price: f64 }

#[ui("/editable-grid-field", title = "Quote")]
pub struct QuoteForm {
    customer: String,
    #[field(inline_editing)] lines: Vec<Line>,
    #[field(read_only)] total: f64,
}

impl Default for QuoteForm {
    fn default() -> Self {
        Self {
            customer: "Acme".into(),
            lines: vec![
                Line { concept: "Consulting".into(), quantity: 2, price: 450.0 },
                Line { concept: "Travel".into(), quantity: 1, price: 120.0 },
            ],
            total: 1020.0,
        }
    }
}

#[actions]
impl QuoteForm {
    #[button("Recalculate")]
    fn recalculate(&mut self) { self.total = self.lines.iter().map(|l| l.quantity as f64 * l.price).sum(); }
}
