// Ship selected orders or ask for confirmation before cancelling them.
import { Crud, title, ui, listToolbarButton, Message, type ActionRequest } from "@mateu-io/server";

class Order {
  id = "";
  customer = "";
  status = "";
}

const rows = Array.from({ length: 50 }, (_, i) => Object.assign(new Order(), {
  id: "ORD-" + (1001 + i), customer: "Customer " + i, status: "Open",
}));

@ui("orders")
@title("Orders — bulk actions")
export class BulkOrdersCrud extends Crud(Order) {
  fetch(search: string) {
    return rows.filter(r => Object.values(r).join(" ").toLowerCase().includes(search.toLowerCase()));
  }
  get(id: string) { return rows.find(r => r.id === id); }
  save(row: Order) {
    if (!row.id) row.id = crypto.randomUUID();
    const i = rows.findIndex(r => r.id === row.id);
    if (i < 0) rows.push(row);
    else rows[i] = row;
  }
  delete(id: string) {
    const i = rows.findIndex(r => r.id === id);
    if (i >= 0) rows.splice(i, 1);
  }

  @listToolbarButton("Mark as shipped")
  markAsShipped(request: ActionRequest) {
    return this.update(request, "Shipped", "marked as shipped");
  }
  @listToolbarButton("Cancel orders", { confirmationRequired: true })
  cancelOrders(request: ActionRequest) {
    return this.update(request, "Cancelled", "cancelled");
  }
  private update(request: ActionRequest, status: string, verb: string) {
    const ids = new Set((request.selectedRows as Order[]).map(r => r.id));
    for (const row of rows) if (ids.has(row.id)) row.status = status;
    return new Message(ids.size + " orders " + verb);
  }
}
