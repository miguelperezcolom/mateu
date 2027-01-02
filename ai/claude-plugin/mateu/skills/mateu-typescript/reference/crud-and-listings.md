# CRUD and listings (TypeScript)

## Crud

`fetch`, `get`, `save`, `delete` give the list (search, filters, sort and paging in memory), the
record view, the edit and new forms, and delete.

```ts
import { Crud, editableOnlyWhenCreating, enumOf, money, required, status, title, ui } from "@mateu-io/server";

export enum ProductStatus {
  Available = "Available",
  OutOfStock = "OutOfStock",
}

export class Product {
  @required() @editableOnlyWhenCreating() id = "";
  @required() name = "";
  @money() price = 0;
  @enumOf(ProductStatus) @status({ Available: "SUCCESS", OutOfStock: "WARNING" }) status = ProductStatus.Available;

  /** The record's name: its page is titled by it. */
  toString(): string {
    return this.name.trim() ? this.name : "New product";
  }
}

const STORE = new Map<string, Product>();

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
```

`@listToolbarButton()` adds a bulk button (the row boxes come with it when it needs rows);
`@viewToolbarButton()` adds a record action.

## Capability listings

`class X extends Listing(Row, { searchable: true, filters: Filters })` with `search(request)`; each
further method adds a capability: `view(id)` rows open, `edit(id)` + `save(form)` edit,
`creationForm()` + `create(form)` create, `deleteAllById(ids)` delete.

```ts
import { Listing, title, ui } from "@mateu-io/server";

export class Book {
  id = "";
  name = "";
}

@ui("/books")
@title("Books")
export class Books extends Listing(Book) {
  search(): Book[] {
    return [];
  }
}
```

The record page of a listing with no edit form shows the record's banners and runs its `@button` /
`@toolbar` methods. `@splitCrud()` keeps the list beside the record.

A list store must still scope by its parent the records a request names (route ids, selections).
