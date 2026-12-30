// The picker updates the total as extras are selected.
import { type ComponentProps, fluent, type wire, ui } from "@mateu-io/server";

const AddOnPicker = fluent<ComponentProps & Omit<wire.AddOnPickerDto, "type">>("AddOnPicker");

@ui("visit-extras")
export class VisitExtras {
  component() {
    return new AddOnPicker({
      currency: "€", totalLabel: "Extras",
      items: [
        { id: "audio", title: "Audio guide", price: 5 },
        { id: "book", title: "Catalogue", price: 18 },
      ],
    });
  }
}
