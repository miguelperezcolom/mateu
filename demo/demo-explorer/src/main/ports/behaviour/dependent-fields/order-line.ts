// Change country to refresh cities and recalculate the total on each edit.
import { action, readOnly, title, trigger, ui } from "@mateu-io/server";

const cities: Record<string, string[]> = {
  Spain: ["Madrid", "Palma", "Seville"],
  France: ["Paris", "Lyon", "Nice"],
  Italy: ["Rome", "Milan", "Naples"],
};

@ui("order-line")
@title("Order line")
@trigger("OnValueChange", "countryChanged", { propertyName: "country" })
@trigger("OnValueChange", "recalculate", { propertyName: "quantity" })
@trigger("OnValueChange", "recalculate", { propertyName: "unitPrice" })
export class OrderLineForm {
  country = "Spain";
  city = "";
  quantity = 1;
  unitPrice = 10;
  @readOnly() total = 10;

  options(field: string) {
    const names = field === "country" ? Object.keys(cities) : field === "city" ? cities[this.country] : [];
    return (names ?? []).map(value => ({ value, label: value }));
  }
  @action()
  countryChanged() {
    if (!cities[this.country]?.includes(this.city)) this.city = "";
    return this;
  }
  @action()
  recalculate() {
    this.total = this.quantity * this.unitPrice;
    return this;
  }
}
