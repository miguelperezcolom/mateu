// Search fifty orders by customer, city or status and filter by amount.
import { Crud, date, enumOf, rangeFilter, title, ui } from "@mateu-io/server";

enum OrderStatus {
  OPEN = "OPEN", ON_HOLD = "ON_HOLD", SHIPPED = "SHIPPED", DELIVERED = "DELIVERED", CANCELLED = "CANCELLED",
}

class Order {
  id = "";
  customer = "";
  city = "";
  @enumOf(OrderStatus) status = OrderStatus.OPEN;
  @date() date = "";
  @rangeFilter() amount = 0;
  items = 0;
}

const customers = ["Ada Lovelace", "Alan Turing", "Grace Hopper", "Linus Torvalds", "Margaret Hamilton",
        "Dennis Ritchie", "Barbara Liskov", "Ken Thompson", "Radia Perlman", "John Backus"];
const cities = ["Palma", "Madrid", "Barcelona", "Valencia", "Sevilla"];
const rows = Array.from({ length: 50 }, (_, i) => Object.assign(new Order(), {
  id: "ORD-" + (1001 + i), customer: customers[i * 7 % 10], city: cities[i * 3 % 5],
  status: Object.values(OrderStatus)[(i * 3 + Math.floor(i / 4)) % 5],
  date: new Date(Date.UTC(2026, 8, 1 + i * 11 % 60)).toISOString().slice(0, 10),
  amount: 25 + i * 37 % 480 + i % 4 * 0.25, items: 1 + i * 13 % 9,
}));

@ui("saved-views")
@title("Orders — views and columns")
export class OrderViewsCrud extends Crud(Order) {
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
}
