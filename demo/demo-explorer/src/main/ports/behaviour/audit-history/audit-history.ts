// Group price and stock changes by save time in the product history.
import { AuditEntry, Crud, title, ui } from "@mateu-io/server";

class Product {
  id = "";
  name = "";
  price = 0;
  stock = 0;
}

const rows = Array.from({ length: 50 }, (_, i) => Object.assign(new Product(), {
  id: "P-" + (1+i), name: "Product " + (1+i), price: 5 + i*7 % 60, stock: i*11 % 30,
}));
const start = new Date("2026-11-02T10:30:00");
const trail = [
  new AuditEntry(start, "ada", "update", "P-1 price", "4.5", "5.0"),
  new AuditEntry(start, "ada", "update", "P-1 stock", "3", "0"),
];

@ui("audit-history")
@title("Price list")
export class PricesCrud extends Crud(Product) {
  fetch() { return rows; }
  get(id: string) { return rows.find(p => p.id === id); }
  override canCreate() { return false; }
  override canDelete() { return false; }
  delete() { throw new Error("Deletion disabled"); }

  save(row: Product) {
    const old = this.get(row.id);
    if (!old) throw new Error("Unknown product");
    const now = new Date();
    for (const field of ["price", "stock"] as const) {
      if (old[field] !== row[field]) trail.push(new AuditEntry(now, "you", "update",
        row.id + " " + field, String(old[field]), String(row[field])));
    }
    Object.assign(old, row);
  }

  history(search: string) {
    return trail.filter(e => (e.field + " " + e.who).toLowerCase().includes(search.toLowerCase()));
  }
}
