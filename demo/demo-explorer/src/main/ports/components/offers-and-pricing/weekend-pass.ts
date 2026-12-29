// An offer can display a price without a purchase action.
import { type ComponentProps, fluent, type wire, ui } from "@mateu-io/server";

const OfferCard = fluent<ComponentProps & Omit<wire.OfferCardDto, "type">>("OfferCard");

@ui("weekend-pass")
export class WeekendPass {
  component() {
    return new OfferCard({
      title: "Weekend pass", subtitle: "Two museums", priceLabel: "€ 24",
    });
  }
}
