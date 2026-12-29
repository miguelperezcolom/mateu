// Select a supplier to change it, or add one with the same editor.
use mateu::prelude::*;
use std::sync::{LazyLock, Mutex};

#[model]
#[derive(Default, Clone)]
pub struct Supplier { id: String, name: String, country: String }

static ROWS: LazyLock<Mutex<Vec<Supplier>>> = LazyLock::new(|| Mutex::new((0..50).map(|i| Supplier {
    id: format!("SUP-{}", 10+i), name: format!("Supplier {}", 10+i),
    country: ["Spain", "Portugal", "France", "Italy"][i%4].into(),
}).collect()));

#[ui("/crud-labels", title = "Suppliers")]
pub struct SuppliersCrud {
    #[field(read_only, on_row_selected("pick"))] suppliers: Vec<Supplier>,
    #[field(read_only)] id: String,
    name: String, country: String,
}

impl Default for SuppliersCrud {
    fn default() -> Self {
        Self { suppliers: ROWS.lock().unwrap().clone(), id: "".into(), name: "".into(), country: "".into() }
    }
}

#[actions]
impl SuppliersCrud {
    #[handler]
    fn pick(&mut self, rows: Selected<Supplier>) -> Effect {
        self.id = rows.0.first().cloned().unwrap_or_default().id;
        self.change()
    }
    #[button("Add supplier")] fn add(&mut self) -> Effect { *self = Self::default(); Effect::Refresh }
    #[button("Change")]
    fn change(&mut self) -> Effect {
        let row = ROWS.lock().unwrap().iter().find(|r| r.id == self.id).cloned().unwrap_or_default();
        self.name = row.name; self.country = row.country;
        Effect::Refresh
    }
    #[button("Save supplier")]
    fn save(&mut self) -> Effect {
        let mut rows = ROWS.lock().unwrap();
        if self.id.is_empty() { self.id = format!("SUP-{}", 10+rows.len()); }
        let row = Supplier { id: self.id.clone(), name: self.name.clone(), country: self.country.clone() };
        if let Some(old) = rows.iter_mut().find(|r| r.id == self.id) { *old = row; } else { rows.push(row); }
        self.suppliers = rows.clone();
        Effect::Refresh
    }
    #[button("Discard")] fn discard(&mut self) -> Effect { self.change() }
}
