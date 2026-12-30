// Two cells follow the same order as the day columns.
import { type ComponentProps, fluent, type wire, ui } from "@mateu-io/server";

const MatrixGrid = fluent<ComponentProps & Omit<wire.MatrixGridDto, "type">>("MatrixGrid");

@ui("daily-sales")
export class DailySales {
  component() {
    return new MatrixGrid({
      columns: [{ id: "mon", label: "Mon" }, { id: "tue", label: "Tue" }],
      sections: [{
        id: "tickets", title: "Tickets",
        rows: [{ id: "sold", label: "Sold", cells: [{ value: "120" }, { value: "95" }] }],
      }],
    });
  }
}
