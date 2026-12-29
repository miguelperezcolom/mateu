// Give the identifier a fixed width and size the carrier and tracking code to their contents.
import { Listing, title, ui, columnWidth } from "@mateu-io/server";

class Shipment {
  @columnWidth("6rem") id = "";
  @columnWidth("auto") carrier = "";
  destination = "";
  @columnWidth("auto") trackingCode = "";
}

const rows = [
  Object.assign(new Shipment(), { id: "SH-1", carrier: "DHL Express", destination: "Palma de Mallorca, Illes Balears", trackingCode: "JD014600006281234567" }),
  Object.assign(new Shipment(), { id: "SH-2", carrier: "UPS", destination: "Madrid", trackingCode: "1Z999AA10123456784" }),
  Object.assign(new Shipment(), { id: "SH-3", carrier: "Correos", destination: "Santiago de Compostela, A Coruña", trackingCode: "PQ4E7A0123456780108001V" }),
  Object.assign(new Shipment(), { id: "SH-4", carrier: "SEUR", destination: "Valencia", trackingCode: "10001234567" }),
];

@ui("column-widths")
@title("Shipments")
export class Shipments extends Listing(Shipment) {
  search() { return rows; }
}
