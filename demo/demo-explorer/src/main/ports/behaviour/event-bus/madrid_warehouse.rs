// Send a stock event to a document listener and a listener scoped to Madrid.
use mateu::prelude::*;

#[ui("/madrid-warehouse", emits = "madrid")]
#[derive(Default)]
pub struct MadridWarehouse;

#[actions]
impl MadridWarehouse {
    #[button("Stock changed")]
    fn stock_changed(&self) -> UiCommand {
        UiCommand::dispatch_event("stock-changed", serde_json::json!({"warehouse":"Madrid"}))
    }
}

#[ui("/stock-board", subscribe_to("stock-changed", "on_stock_changed"))]
#[derive(Default)]
pub struct StockBoard { #[field(read_only)] changes_heard: i64 }

#[actions]
impl StockBoard {
    #[action] fn on_stock_changed(&mut self) { self.changes_heard += 1; }
}

#[ui("/madrid-listener", subscribe_to("stock-changed", "heard", source = "COMPONENT", from = "madrid"))]
#[derive(Default)]
pub struct MadridListener { #[field(read_only)] times: i64 }

#[actions]
impl MadridListener {
    #[action] fn heard(&mut self) { self.times += 1; }
}
