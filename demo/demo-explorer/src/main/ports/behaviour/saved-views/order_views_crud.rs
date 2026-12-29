// Search fifty orders by customer, city or status and filter by amount.
use mateu::prelude::*;
use std::sync::{LazyLock, Mutex};
use chrono::{NaiveDate, Duration};

#[derive(Choices, Clone, Debug, Default)]
enum OrderStatus { #[default] Open, OnHold, Shipped, Delivered, Cancelled }

#[model]
#[derive(Default, Clone)]
pub struct Order {
    id: String, customer: String, city: String, status: OrderStatus, date: NaiveDate,
    #[field(range_filter)] amount: f64,
    items: i32,
}

static ROWS: LazyLock<Mutex<Vec<Order>>> = LazyLock::new(|| {
    use OrderStatus::*;
    let customers = ["Ada Lovelace", "Alan Turing", "Grace Hopper", "Linus Torvalds", "Margaret Hamilton",
        "Dennis Ritchie", "Barbara Liskov", "Ken Thompson", "Radia Perlman", "John Backus"];
    let cities = ["Palma", "Madrid", "Barcelona", "Valencia", "Sevilla"];
    Mutex::new((0usize..50).map(|i| Order {
        id: format!("ORD-{}", 1001+i), customer: customers[i*7 % 10].into(), city: cities[i*3 % 5].into(),
        status: [Open, OnHold, Shipped, Delivered, Cancelled][(i*3 + i/4) % 5].clone(),
        date: NaiveDate::from_ymd_opt(2026, 9, 1).unwrap() + Duration::days((i*11 % 60) as i64),
        amount: (25 + i*37 % 480) as f64 + (i%4) as f64 * 0.25, items: (1 + i*13 % 9) as i32,
    }).collect())
});

#[ui("/saved-views", title = "Orders — views and columns")]
#[derive(Default)]
pub struct OrderViewsCrud;

impl Crud for OrderViewsCrud {
    type Row = Order;
    async fn fetch(&self, text: &str) -> Result<Vec<Order>, ActionError> {
        Ok(ROWS.lock().unwrap().iter().filter(|r| format!("{} {} {} {:?}", r.id, r.customer, r.city, r.status)
            .to_lowercase().contains(&text.to_lowercase())).cloned().collect())
    }
    async fn get(&self, id: &str) -> Result<Option<Order>, ActionError> {
        Ok(ROWS.lock().unwrap().iter().find(|r| r.id == id).cloned())
    }
    async fn save(&self, mut row: Order) -> Result<(), ActionError> {
        let mut rows = ROWS.lock().unwrap();
        if row.id.is_empty() { row.id = (1..).map(|i| format!("new-{i}")).find(|id| rows.iter().all(|r| r.id != *id)).unwrap(); }
        if let Some(old) = rows.iter_mut().find(|r| r.id == row.id) { *old = row; } else { rows.push(row); }
        Ok(())
    }
    async fn delete(&self, id: &str) -> Result<(), ActionError> {
        ROWS.lock().unwrap().retain(|r| r.id != id);
        Ok(())
    }
}
