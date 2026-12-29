// Edit stock in a grid and save changed rows when the items field changes.
use mateu::prelude::*;
use std::sync::{LazyLock, Mutex};

#[model]
#[derive(Default, Clone)]
pub struct Item {
    #[field(read_only)] id: String,
    name: String,
    stock: i32,
    price: f64,
    active: bool,
}

static STORE: LazyLock<Mutex<Vec<Item>>> = LazyLock::new(|| Mutex::new((0..50).map(|i| Item {
    id: format!("SKU-{}", 500 + i), name: format!("Item {i}"), stock: i * 17 % 120,
    price: 1.5 + f64::from(i * 7 % 30), active: i % 6 != 0,
}).collect()));

#[ui("/stock", title = "Stock", trigger("OnValueChange", "save", property_name = "items"))]
pub struct StockCrud {
    #[field(inline_editing)] items: Vec<Item>,
}

impl Default for StockCrud {
    fn default() -> Self { Self { items: STORE.lock().unwrap().clone() } }
}

#[actions]
impl StockCrud {
    #[action]
    fn save(&self) {
        let mut store = STORE.lock().unwrap();
        for row in &self.items {
            if let Some(item) = store.iter_mut().find(|i| i.id == row.id) { item.clone_from(row); }
        }
    }
}
