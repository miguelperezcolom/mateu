// Ask for an address only for home delivery.
import { plainText, required, step, title, ui, Wizard, wizardCompletionAction, wizardProgress, enumOf } from "@mateu-io/server";

enum DeliveryMethod { PICKUP_IN_STORE = "PICKUP_IN_STORE", HOME_DELIVERY = "HOME_DELIVERY" }

@ui("branching")
@title("Delivery")
@wizardProgress("bar")
export class DeliveryWizard extends Wizard {
  @step(1) @required() @enumOf(DeliveryMethod) method = DeliveryMethod.PICKUP_IN_STORE;
  @step(2) @required() street = "";
  @step(2) @required() city = "";
  @step(3) notes = "";
  @step(4) @plainText() message = "";

  override stepTitle(n: number) { return ["How", "Address", "Confirm", "Done"][n - 1]; }
  override stepApplies(n: number) { return n !== 2 || this.method === DeliveryMethod.HOME_DELIVERY; }

  @wizardCompletionAction("Place order", { availableFromStep: 3 })
  placeOrder() {
    this.message = this.method === DeliveryMethod.HOME_DELIVERY
      ? "Order placed — shipping to " + this.street + ", " + this.city + "." : "Order placed — pick it up in store.";
  }
}
