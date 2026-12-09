// The app the test harness drives in harness.test.ts: a shell, a CRUD and a form (Python's harness_app.py).
import { app, button, Crud, editableOnlyWhenCreating, enumOf, eyesOnly, menuItem, Message, required, title, ui } from "../../src/index.js";

export enum HarnessStatus {
  Available = "Available",
  OutOfStock = "OutOfStock",
}

export class HarnessProduct {
  // a product code the user types on create (without the marker the id would be technical)
  @required() @editableOnlyWhenCreating() id = "";
  @required() name = "";
  price = 0;
  @enumOf(HarnessStatus) status = HarnessStatus.Available;

  toString(): string {
    return this.name || "New product";
  }
}

export const STORE = new Map<string, HarnessProduct>();

export function reset(): void {
  STORE.clear();
  for (const [id, name, price] of [
    ["P-001", "Espresso machine", 249.0],
    ["P-002", "Coffee grinder", 89.5],
    ["P-003", "Milk frother", 39.9],
  ] as const) {
    STORE.set(id, Object.assign(new HarnessProduct(), { id, name, price }));
  }
}

@ui("/harness-products")
@title("Products")
export class HarnessProducts extends Crud(HarnessProduct) {
  fetch(): HarnessProduct[] {
    return [...STORE.values()];
  }
  get(id: string): HarnessProduct | undefined {
    return STORE.get(id);
  }
  save(p: HarnessProduct): void {
    STORE.set(p.id, p);
  }
  delete(id: string): void {
    STORE.delete(id);
  }
}

@ui("/harness-greeting")
@title("Greeting")
export class HarnessGreeting {
  @required() name = "";
  @eyesOnly({ roles: ["admin"] }) note = "only admins";

  @button()
  greet(): Message {
    return new Message(`Hello ${this.name}!`);
  }
}

@ui("")
@app("Harness app", { homeRoute: "/harness-products" })
export class HarnessShell {
  @menuItem({ label: "Products", view: HarnessProducts })
  products(): void {}

  @menuItem({ label: "Greeting", view: HarnessGreeting })
  greeting(): void {}
}

export const HARNESS_CLASSES = [HarnessShell, HarnessProducts, HarnessGreeting];
