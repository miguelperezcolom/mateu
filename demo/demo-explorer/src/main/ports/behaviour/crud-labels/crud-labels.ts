// Select a supplier to change it, or add one with the same editor.
import { action, type ActionRequest, button, listOf, onRowSelected, readOnly, title, ui } from "@mateu-io/server";

class Supplier {
  id = "";
  name = "";
  country = "";
}

const countries = ["Spain", "Portugal", "France", "Italy"];
const rows = Array.from({ length: 50 }, (_, i) => ({
  id: "SUP-" + (10+i), name: "Supplier " + (10+i), country: countries[i%4]!,
}));

@ui("crud-labels")
@title("Suppliers")
export class SuppliersCrud {
  @listOf(Supplier) @readOnly() @onRowSelected("pick") suppliers = rows;
  @readOnly() id = "";
  name = "";
  country = "";

  @action()
  pick(request: ActionRequest) {
    this.id = (request.selectedRows?.[0] as Supplier | undefined)?.id ?? "";
    return this.change();
  }

  @button("Add supplier")
  add() { this.id = this.name = this.country = ""; return this; }

  @button("Change")
  change() {
    const row = rows.find(r => r.id === this.id);
    this.name = row?.name ?? "";
    this.country = row?.country ?? "";
    return this;
  }

  @button("Save supplier")
  save() {
    this.id ||= "SUP-" + (10 + rows.length);
    const i = rows.findIndex(r => r.id === this.id);
    rows[i < 0 ? rows.length : i] = { id: this.id, name: this.name, country: this.country };
    this.suppliers = rows;
    return this;
  }

  @button("Discard") discard() { return this.change(); }
}
