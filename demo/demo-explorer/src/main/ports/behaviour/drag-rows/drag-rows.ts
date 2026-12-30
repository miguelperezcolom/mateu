// Move selected orders between Open, On hold and Shipped.
import { action, type ActionRequest, button, listOf, onRowSelected, readOnly, title, ui } from "@mateu-io/server";

class Order {
  id = "";
  customer = "";
  city = "";
  status = "";
  amount = 0;
}

const customers = ["Ada Lovelace", "Alan Turing", "Grace Hopper", "Linus Torvalds", "Margaret Hamilton",
        "Dennis Ritchie", "Barbara Liskov", "Ken Thompson", "Radia Perlman", "John Backus"];
const cities = ["Palma", "Madrid", "Barcelona", "Valencia", "Sevilla"];
const targets = ["Open", "On hold", "Shipped"];
const rows = Array.from({ length: 50 }, (_, i) => ({
  id: "ORD-" + (1001+i), customer: customers[i*7%10]!, city: cities[i*3%5]!,
  status: targets[(i*3 + Math.floor(i/4))%5]!, amount: 25 + i*37%480 + i%4*0.25,
})).filter(row => row.status);

@ui("drag-rows")
@title("Order triage")
export class OrderTriage {
  @listOf(Order) @readOnly() @onRowSelected("pick") orders = rows;
  @readOnly() selected = "";

  @action()
  pick(request: ActionRequest) {
    this.selected = (request.selectedRows as Order[] | undefined)?.map(r => r.id).join(",") ?? "";
    return this;
  }

  private move(status: string) {
    for (const row of rows) if (this.selected.split(",").includes(row.id)) row.status = status;
    this.orders = rows;
    return this;
  }

  @button("Open") open() { return this.move("Open"); }
  @button("On hold") hold() { return this.move("On hold"); }
  @button("Shipped") ship() { return this.move("Shipped"); }
}
