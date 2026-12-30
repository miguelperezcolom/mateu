// Reject orders over the credit limit before changing the store.
use mateu::prelude::*;
use std::sync::{LazyLock, Mutex};

#[model]
#[derive(Default, Clone)]
pub struct Order {
    id: String,
    customer: String,
    amount: f64,
}

static ROWS: LazyLock<Mutex<Vec<Order>>> = LazyLock::new(|| Mutex::new((0..50).map(|i| Order {
    id: format!("ORD-{}", 1001 + i), customer: format!("Customer {i}"), amount: 25.0 + f64::from(i * 37 % 480),
}).collect()));

#[ui("/orders", title = "Orders — edit in a drawer", edit_in_drawer)]
#[derive(Default)]
pub struct DrawerOrdersCrud;

impl Crud for DrawerOrdersCrud {
    type Row = Order;
    async fn fetch(&self, text: &str) -> Result<Vec<Order>, ActionError> {
        let text = text.to_lowercase();
        Ok(ROWS.lock().unwrap().iter().filter(|r| format!("{} {}", r.id, r.customer)
            .to_lowercase().contains(&text)).cloned().collect())
    }
    async fn get(&self, id: &str) -> Result<Option<Order>, ActionError> {
        Ok(ROWS.lock().unwrap().iter().find(|r| r.id == id).cloned())
    }
    async fn save(&self, mut row: Order) -> Result<(), ActionError> {
        if row.amount > 10000.0 {
            return Err(UserError::titled("Over the credit limit", "An order cannot exceed 10,000.").into());
        }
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
