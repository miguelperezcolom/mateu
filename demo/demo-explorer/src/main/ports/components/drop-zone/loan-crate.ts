// This destination accepts rows of the artwork drag type.
import { type ComponentProps, fluent, type wire, ui } from "@mateu-io/server";

const DropZone = fluent<ComponentProps & Omit<wire.DropZoneDto, "type">>("DropZone");

@ui("loan-crate")
export class LoanCrate {
  component() {
    return new DropZone({
      accept: "artwork", title: "Crate 1", subtitle: "Paris",
    });
  }
}
