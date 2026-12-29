// Change country to refresh cities and recalculate the total on each edit.
use mateu::prelude::*;

#[ui("/order-line", title = "Order line",
    trigger("OnValueChange", "country_changed", property_name = "country"),
    trigger("OnValueChange", "recalculate", property_name = "quantity"),
    trigger("OnValueChange", "recalculate", property_name = "unitPrice")
)]
pub struct OrderLineForm {
    country: String,
    city: String,
    quantity: i64,
    unit_price: f64,
    #[field(read_only)] total: f64,
}

impl Default for OrderLineForm {
    fn default() -> Self {
        Self { country: "Spain".into(), city: String::new(), quantity: 1, unit_price: 10.0, total: 10.0 }
    }
}

impl Page for OrderLineForm {
    fn options(&self, field: &str) -> Vec<wire::OptionDto> {
        let values = match (field, self.country.as_str()) {
            ("country", _) => ["Spain", "France", "Italy"],
            ("city", "Spain") => ["Madrid", "Palma", "Seville"],
            ("city", "France") => ["Paris", "Lyon", "Nice"],
            ("city", "Italy") => ["Rome", "Milan", "Naples"],
            _ => return vec![],
        };
        values.into_iter().map(|s| wire::OptionDto::new().value(s).label(s)).collect()
    }
}

#[actions]
impl OrderLineForm {
    #[action]
    fn country_changed(&mut self) { self.city.clear(); }
    #[action]
    fn recalculate(&mut self) { self.total = self.quantity as f64 * self.unit_price; }
}
