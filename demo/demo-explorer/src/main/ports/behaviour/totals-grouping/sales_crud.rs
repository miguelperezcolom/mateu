// Group fifty sales by region and sum units and amounts.
use mateu::prelude::*;
use std::sync::{LazyLock, Mutex};

#[model]
#[derive(Default, Clone)]
pub struct Sale {
    id: String,
    #[field(group_by)] region: String,
    product: String,
    #[field(aggregate ="sum")] units: i32,
    #[field(aggregate ="sum")] amount: f64,
}

const REGIONS: [&str; 4] = ["North", "South", "East", "West"];
const PRODUCTS: [&str; 5] = ["Chairs", "Tables", "Lamps", "Shelves", "Desks"];
static ROWS: LazyLock<Mutex<Vec<Sale>>> = LazyLock::new(|| Mutex::new((0..50).map(|i| Sale {
    id: format!("S-{}", 101 + i), region: REGIONS[(i * 3 % 4) as usize].into(),
    product: PRODUCTS[(i % 5) as usize].into(), units: 1 + i * 7 % 12,
    amount: f64::from((1 + i * 7 % 12) * (20 + i * 13 % 90)),
}).collect()));

#[ui("/sales", title = "Sales by region")]
#[derive(Default)]
pub struct SalesCrud;

impl Crud for SalesCrud {
    type Row = Sale;
    async fn fetch(&self, text: &str) -> Result<Vec<Sale>, ActionError> {
        let text = text.to_lowercase();
        Ok(ROWS.lock().unwrap().iter().filter(|r| format!("{} {}", r.id, r.region)
            .to_lowercase().contains(&text)).cloned().collect())
    }
    async fn get(&self, id: &str) -> Result<Option<Sale>, ActionError> {
        Ok(ROWS.lock().unwrap().iter().find(|r| r.id == id).cloned())
    }
    async fn save(&self, mut row: Sale) -> Result<(), ActionError> {
        let mut rows = ROWS.lock().unwrap();
        if row.id.is_empty() {
            row.id = (1..).map(|i| format!("new-{i}")).find(|id| rows.iter().all(|r| r.id != *id)).unwrap();
        }
        if let Some(old) = rows.iter_mut().find(|r| r.id == row.id) { *old = row; } else { rows.push(row); }
        Ok(())
    }
    async fn delete(&self, id: &str) -> Result<(), ActionError> {
        ROWS.lock().unwrap().retain(|r| r.id != id);
        Ok(())
    }
}
