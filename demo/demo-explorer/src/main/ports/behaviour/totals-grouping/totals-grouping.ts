// Group fifty sales by region and sum units and amounts.
import { Crud, title, ui, aggregate, groupBy } from "@mateu-io/server";

class Sale {
  id = "";
  @groupBy() region = "";
  product = "";
  @aggregate("sum") units = 0;
  @aggregate("sum") amount = 0;
}

const regions = ["North", "South", "East", "West"];
const products = ["Chairs", "Tables", "Lamps", "Shelves", "Desks"];
const rows = Array.from({ length: 50 }, (_, i) => Object.assign(new Sale(), {
  id: "S-" + (101 + i), region: regions[i * 3 % 4]!, product: products[i % 5]!,
  units: 1 + i * 7 % 12, amount: (1 + i * 7 % 12) * (20 + i * 13 % 90),
}));

@ui("sales")
@title("Sales by region")
export class SalesCrud extends Crud(Sale) {
  fetch(search: string) {
    return rows.filter(r => Object.values(r).join(" ").toLowerCase().includes(search.toLowerCase()));
  }
  get(id: string) { return rows.find(r => r.id === id); }
  save(row: Sale) {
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
