// Send a stock event to a document listener and a listener scoped to Madrid.
import { action, button, emits, readOnly, subscribeTo, ui, UICommand } from "@mateu-io/server";

@ui("madrid-warehouse")
@emits("madrid")
export class MadridWarehouse {
  @button("Stock changed")
  stockChanged() { return UICommand.dispatchEvent("stock-changed", { warehouse: "Madrid" }); }
}

@ui("stock-board")
@subscribeTo({ event: "stock-changed", action: "onStockChanged" })
export class StockBoard {
  @readOnly() changesHeard = 0;
  @action() onStockChanged() { this.changesHeard++; return this; }
}

@ui("madrid-listener")
@subscribeTo({ event: "stock-changed", action: "heard", source: "COMPONENT", from: "madrid" })
export class MadridListener {
  @readOnly() times = 0;
  @action() heard() { this.times++; return this; }
}
