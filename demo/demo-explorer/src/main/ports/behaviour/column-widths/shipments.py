# Give the identifier a fixed width and size the carrier and tracking code to their contents.
from dataclasses import dataclass
from typing import Annotated
from mateu_ui.uidl import Listing, ListingData, title, ui, ColumnWidth


@dataclass
class Shipment:
    id: Annotated[str, ColumnWidth("6rem")] = ""
    carrier: Annotated[str, ColumnWidth("auto")] = ""
    destination: str = ""
    tracking_code: Annotated[str, ColumnWidth("auto")] = ""


ROWS = [
    Shipment("SH-1", "DHL Express", "Palma de Mallorca, Illes Balears", "JD014600006281234567"),
    Shipment("SH-2", "UPS", "Madrid", "1Z999AA10123456784"),
    Shipment("SH-3", "Correos", "Santiago de Compostela, A Coruña", "PQ4E7A0123456780108001V"),
    Shipment("SH-4", "SEUR", "Valencia", "10001234567"),
]


@ui("column-widths")
@title("Shipments")
class Shipments(Listing[Shipment]):
    def search(self, request, http=None):
        return ListingData.of(ROWS)
