// Ship selected orders or ask for confirmation before cancelling them.
use mateu::prelude::*;
use std::sync::{LazyLock, Mutex};

#[model]
#[derive(Default, Clone)]
pub struct Order {
    id: String,
    customer: String,
    status: String,
}

static ROWS: LazyLock<Mutex<Vec<Order>>> = LazyLock::new(|| Mutex::new((0..50).map(|i| Order {
    id: format!("ORD-{}", 1001 + i), customer: format!("Customer {i}"), status: "Open".into(),
}).collect()));

#[ui("/orders", title = "Orders — bulk actions")]
#[derive(Default)]
pub struct BulkOrdersCrud;

impl Crud for BulkOrdersCrud {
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

#[actions]
impl BulkOrdersCrud {
    #[list_toolbar_button("Mark as shipped")]
    fn mark_as_shipped(&self, selected: Selected<Order>) -> Message {
        update(selected, "Shipped", "marked as shipped")
    }
    #[list_toolbar_button("Cancel orders", confirmation_required = true)]
    fn cancel_orders(&self, selected: Selected<Order>) -> Message {
        update(selected, "Cancelled", "cancelled")
    }
}

fn update(selected: Selected<Order>, status: &str, verb: &str) -> Message {
    for row in ROWS.lock().unwrap().iter_mut() {
        if selected.0.iter().any(|r| r.id == row.id) { row.status = status.into(); }
    }
    Message::new(format!("{} orders {verb}", selected.0.len()))
}
