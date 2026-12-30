// Give the identifier a fixed width and size the carrier and tracking code to their contents.
using Mateu.Uidl;

public class Shipment
{
    [ColumnWidth("6rem")] public string Id { get; set; } = "";
    [ColumnWidth("auto")] public string Carrier { get; set; } = "";
    public string Destination { get; set; } = "";
    [ColumnWidth("auto")] public string TrackingCode { get; set; } = "";
}

[UI("column-widths"), Title("Shipments")]
public class Shipments : IListing<Shipment>
{
    static readonly List<Shipment> Rows =
    [
        new() { Id = "SH-1", Carrier = "DHL Express", Destination = "Palma de Mallorca, Illes Balears", TrackingCode = "JD014600006281234567" },
        new() { Id = "SH-2", Carrier = "UPS", Destination = "Madrid", TrackingCode = "1Z999AA10123456784" },
        new() { Id = "SH-3", Carrier = "Correos", Destination = "Santiago de Compostela, A Coruña", TrackingCode = "PQ4E7A0123456780108001V" },
        new() { Id = "SH-4", Carrier = "SEUR", Destination = "Valencia", TrackingCode = "10001234567" },
    ];

    public ListingData<Shipment> Search(SearchRequest request) => ListingData.From(Rows);
}
