// Edit stock in a grid and save changed rows when the items field changes.
import { action, inlineEditing, listOf, readOnly, title, trigger, ui } from "@mateu-io/server";

class Item {
  @readOnly() id = "";
  name = "";
  stock = 0;
  price = 0;
  active = true;
}

const store = Array.from({ length: 50 }, (_, i) => Object.assign(new Item(), {
  id: "SKU-" + (500 + i), name: "Item " + i, stock: i * 17 % 120, price: 1.5 + i * 7 % 30, active: i % 6 !== 0,
}));

@ui("stock")
@title("Stock")
@trigger("OnValueChange", "save", { propertyName: "items" })
export class StockCrud {
  @listOf(Item) @inlineEditing()
  items = store.map(row => Object.assign(new Item(), row));

  @action()
  save() {
    for (const row of this.items) {
      const item = store.find(i => i.id === row.id);
      if (item) Object.assign(item, row);
    }
    return this;
  }
}
