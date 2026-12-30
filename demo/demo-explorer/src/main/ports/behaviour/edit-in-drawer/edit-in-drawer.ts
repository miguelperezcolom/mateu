// Reject orders over the credit limit before changing the store.
import { Crud, title, ui, UserFacingException } from "@mateu-io/server";

class Order {
  id = "";
  customer = "";
  amount = 0;
}

const rows = Array.from({ length: 50 }, (_, i) => Object.assign(new Order(), {
  id: "ORD-" + (1001 + i), customer: "Customer " + i, amount: 25 + i * 37 % 480,
}));

@ui("orders")
@title("Orders — edit in a drawer")
export class DrawerOrdersCrud extends Crud(Order) {
  fetch(search: string) {
    return rows.filter(r => Object.values(r).join(" ").toLowerCase().includes(search.toLowerCase()));
  }
  get(id: string) { return rows.find(r => r.id === id); }
  save(row: Order) {
    if (row.amount > 10000) throw new UserFacingException("An order cannot exceed 10,000.", "Over the credit limit");
    if (!row.id) row.id = crypto.randomUUID();
    const i = rows.findIndex(r => r.id === row.id);
    if (i < 0) rows.push(row);
    else rows[i] = row;
  }
  delete(id: string) {
    const i = rows.findIndex(r => r.id === id);
    if (i >= 0) rows.splice(i, 1);
  }
}
