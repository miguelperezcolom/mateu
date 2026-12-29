// Group price and stock changes by save time in the product history.
use mateu::prelude::*;
use std::sync::{LazyLock, Mutex};

#[model]
#[derive(Default, Clone)]
pub struct Product { id: String, name: String, price: f64, stock: i32 }

static ROWS: LazyLock<Mutex<Vec<Product>>> = LazyLock::new(|| Mutex::new((0..50).map(|i| Product {
    id: format!("P-{}", 1+i), name: format!("Product {}", 1+i), price: (5+i*7%60) as f64, stock: i*11%30,
}).collect()));

fn entry(time: &str, who: &str, field: &str, from: &str, to: &str) -> AuditEntry {
    AuditEntry { when: time.into(), who: Some(who.into()), action: Some("update".into()),
        field: Some(field.into()), old_value: Some(from.into()), new_value: Some(to.into()) }
}
static TRAIL: LazyLock<Mutex<Vec<AuditEntry>>> = LazyLock::new(|| Mutex::new(vec![
    entry("2026-11-02T10:30:00", "ada", "P-1 price", "4.5", "5.0"),
    entry("2026-11-02T10:30:00", "ada", "P-1 stock", "3", "0"),
]));

#[ui("/audit-history", title = "Price list")]
#[derive(Default)]
pub struct PricesCrud;

impl Crud for PricesCrud {
    type Row = Product;
    fn can_create(&self) -> bool { false }
    fn can_delete(&self) -> bool { false }
    async fn delete(&self, _: &str) -> Result<(), ActionError> { Err(UserError::new("Deletion disabled").into()) }
    async fn fetch(&self, _: &str) -> Result<Vec<Product>, ActionError> { Ok(ROWS.lock().unwrap().clone()) }
    async fn get(&self, id: &str) -> Result<Option<Product>, ActionError> {
        Ok(ROWS.lock().unwrap().iter().find(|p| p.id == id).cloned())
    }
    async fn save(&self, row: Product) -> Result<(), ActionError> {
        let mut rows = ROWS.lock().unwrap();
        let old = rows.iter_mut().find(|p| p.id == row.id).ok_or(UserError::new("Unknown product"))?;
        let now = chrono::Local::now().format("%Y-%m-%dT%H:%M:%S").to_string();
        for (f, a, b) in [("price", old.price, row.price), ("stock", old.stock as f64, row.stock as f64)] {
            if a != b { TRAIL.lock().unwrap().push(entry(&now, "you", &format!("{} {f}", row.id), &a.to_string(), &b.to_string())); }
        }
        *old = row;
        Ok(())
    }
}
impl Audited for PricesCrud {
    async fn history(&self, q: Query<AuditFilters>) -> Result<Found<AuditEntry>, ActionError> {
        Ok(TRAIL.lock().unwrap().iter().filter(|e| format!("{:?} {:?}", e.field, e.who)
            .to_lowercase().contains(&q.text.to_lowercase())).cloned().collect::<Vec<_>>().into())
    }
}
