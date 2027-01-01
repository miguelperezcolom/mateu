// The whole UI: an app shell (Shell) with a menu, a home page (Home) and a CRUD over Product.
import { app, Crud, editableOnlyWhenCreating, enumOf, menuItem, money, plainText, required, status, title, ui } from "@mateu-io/server";

export enum ProductStatus {
  Available = "Available",
  OutOfStock = "OutOfStock",
  Discontinued = "Discontinued",
}

/** The model, declared once: columns, form fields and validation are derived from it. */
export class Product {
  // a product code the user types on create (without the marker the id is technical: the store assigns it)
  @required() @editableOnlyWhenCreating() id = "";
  @required() name = "";
  @money() price = 0;
  @enumOf(ProductStatus) @status({ Available: "SUCCESS", OutOfStock: "WARNING" }) status = ProductStatus.Available;

  /** The record's name: its page is titled "Espresso machine", not "Product". */
  toString(): string {
    return this.name.trim() ? this.name : "New product";
  }
}

function product(id: string, name: string, price: number, status: ProductStatus): Product {
  return Object.assign(new Product(), { id, name, price, status });
}

// The view model is created per request; the data lives in a module-level store that outlives it.
const STORE = new Map<string, Product>(
  [
    product("P-001", "Espresso machine", 249.0, ProductStatus.Available),
    product("P-002", "Coffee grinder", 89.5, ProductStatus.Available),
    product("P-003", "Milk frother", 39.9, ProductStatus.OutOfStock),
    product("P-004", "Pour-over kettle", 59.0, ProductStatus.Discontinued),
  ].map((p) => [p.id, p]),
);

/** A CRUD over Product at /products: listing, create, detail, edit and delete. */
@ui("/products")
@title("Products")
export class Products extends Crud(Product) {
  fetch(): Product[] {
    return [...STORE.values()];
  }
  get(id: string): Product | undefined {
    return STORE.get(id);
  }
  save(p: Product): void {
    STORE.set(p.id, p);
  }
  delete(id: string): void {
    STORE.delete(id);
  }
}

/** The home page. */
@ui("/home")
@title("My app")
export class Home {
  @plainText() welcome = "Search, create, edit and delete products: a whole CRUD derived from one class.";
  @plainText() next = "Write a class for your next screen and add a @menuItem method returning it to Shell.";
}

/** The app shell: its menu. */
@ui("")
@app("My app")
export class Shell {
  @menuItem({ label: "Home", view: Home })
  home(): void {}

  @menuItem({ label: "Products", view: Products })
  products(): void {}
}
