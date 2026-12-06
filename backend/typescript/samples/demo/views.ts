// The demo UI: an app shell with a menu, a form and a CRUD over Product.
import {
  app,
  button,
  Crud,
  editableOnlyWhenCreating,
  enumOf,
  menuItem,
  Message,
  money,
  required,
  section,
  title,
  ui,
} from "../../src/index.js";

export enum ProductStatus {
  Available = "Available",
  OutOfStock = "OutOfStock",
  Discontinued = "Discontinued",
}

export class Product {
  @required() @editableOnlyWhenCreating() id = "";
  @required() name = "";
  @money() price = 0;
  @enumOf(ProductStatus) status = ProductStatus.Available;

  toString(): string {
    return this.name.trim() ? this.name : "New product";
  }
}

const STORE = new Map<string, Product>(
  [
    ["P-001", "Espresso machine", 249.0, ProductStatus.Available],
    ["P-002", "Coffee grinder", 89.5, ProductStatus.Available],
    ["P-003", "Milk frother", 39.9, ProductStatus.OutOfStock],
  ].map(([id, name, price, status]) => [id as string, Object.assign(new Product(), { id, name, price, status })]),
);

@ui("/products")
@title("Products")
export class Products extends Crud(Product) {
  fetch(): Product[] {
    return [...STORE.values()];
  }
  get(id: string): Product | undefined {
    return STORE.get(id);
  }
  save(product: Product): void {
    STORE.set(product.id, product);
  }
  delete(id: string): void {
    STORE.delete(id);
  }
}

@ui("/contact")
@title("Contact us")
export class ContactForm {
  @section("You") @required() name = "";
  email = "";
  @section("Your message") message = "";

  @button("Send")
  send(): Message {
    return Message.success(`Thanks, ${this.name}: we will answer soon.`);
  }
}

@ui("")
@app("Mateu demo")
export class Shell {
  @menuItem({ label: "Products", view: Products })
  products(): void {}

  @menuItem({ label: "Contact", view: ContactForm })
  contact(): void {}
}
