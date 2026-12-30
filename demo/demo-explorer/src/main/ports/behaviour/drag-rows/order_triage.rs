// Move selected orders between Open, On hold and Shipped.
use mateu::prelude::*;
#[model]
#[derive(Default, Clone)]
pub struct Order { id: String, customer: String, city: String, status: String, amount: f64 }

#[ui("/drag-rows", title = "Order triage")]
pub struct OrderTriage {
    #[field(read_only, on_row_selected("pick"))] orders: Vec<Order>,
    #[field(read_only)] selected: String,
}

impl Default for OrderTriage {
    fn default() -> Self {
        let customers = ["Ada Lovelace", "Alan Turing", "Grace Hopper", "Linus Torvalds", "Margaret Hamilton",
        "Dennis Ritchie", "Barbara Liskov", "Ken Thompson", "Radia Perlman", "John Backus"];
        let cities = ["Palma", "Madrid", "Barcelona", "Valencia", "Sevilla"];
        let targets = ["Open", "On hold", "Shipped"];
        let orders = (0..50).filter(|i| (i*3+i/4)%5 < 3).map(|i| Order {
            id: format!("ORD-{}", 1001+i), customer: customers[i*7%10].into(), city: cities[i*3%5].into(),
            status: targets[(i*3+i/4)%5].into(), amount: (25+i*37%480) as f64 + (i%4) as f64*0.25,
        }).collect();
        Self { orders, selected: String::new() }
    }
}

#[actions]
impl OrderTriage {
    #[handler]
    fn pick(&mut self, rows: Selected<Order>) -> Effect {
        self.selected = rows.0.iter().map(|r| r.id.as_str()).collect::<Vec<_>>().join(",");
        Effect::Refresh
    }

    fn set_status(&mut self, status: &str) -> Effect {
        for row in &mut self.orders {
            if self.selected.split(',').any(|id| id == row.id) { row.status = status.into(); }
        }
        Effect::Refresh
    }

    #[button("Open")] fn open(&mut self) -> Effect { self.set_status("Open") }
    #[button("On hold")] fn hold(&mut self) -> Effect { self.set_status("On hold") }
    #[button("Shipped")] fn ship(&mut self) -> Effect { self.set_status("Shipped") }
}
