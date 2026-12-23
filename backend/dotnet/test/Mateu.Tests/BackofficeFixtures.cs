using Mateu.Uidl;

namespace Mateu.Tests.Wire.Backoffice;

// The fixtures of the wave-1 back-office cases (cell-icons-tones, group-span, summary-band): the
// twins of Java's BackofficeConformanceFixtures, same semantics.

// ── cell-icons-tones ────────────────────────────────────────────────────────────────────────────

[ToneWhen("row.amount < 0", "danger")]
public class Shipment
{
    public string Ref { get; set; } = "";

    [IconFor("AIR", "vaadin:airplane", Label = "Air"), IconFor("SEA", "vaadin:boat", Tone = "info")]
    public string Mode { get; set; } = "";

    [ToneWhen("row.amount < 0", "danger"), ToneWhen("row.amount > 1000", "success")]
    public double Amount { get; set; }
}

[UI("conformance/cell-icons-tones"), Title("Shipments")]
public class ShipmentsListing : IListing<Shipment>
{
    public ListingData<Shipment> Search(SearchRequest request) =>
        ListingData.From(new List<Shipment> { new() { Ref = "S-1", Mode = "AIR", Amount = 1200 } });
}

// ── group-span ──────────────────────────────────────────────────────────────────────────────────

public class OrderItem
{
    [GroupBy(Display = GroupDisplay.Span, Columns = ["orderRef", "customer"])]
    public string OrderRef { get; set; } = "";
    public string Customer { get; set; } = "";
    public string Item { get; set; } = "";
    public int Qty { get; set; }
}

[UI("conformance/group-span"), Title("Order items")]
public class OrderItemsListing : IListing<OrderItem>
{
    public ListingData<OrderItem> Search(SearchRequest request) =>
        ListingData.From(new List<OrderItem> { new() { OrderRef = "A-1", Customer = "Ann", Item = "Room", Qty = 1 } });
}

// ── summary-band ────────────────────────────────────────────────────────────────────────────────

[Summary("currency")]
public class Payment
{
    public string Ref { get; set; } = "";
    public string Currency { get; set; } = "";
    [Money, Aggregate(AggregateFunction.Sum)] public double Amount { get; set; }
    [Aggregate(AggregateFunction.Count)] public string? Invoice { get; set; }
}

[UI("conformance/summary-band"), Title("Payments")]
public class PaymentsListing : IListing<Payment>
{
    public ListingData<Payment> Search(SearchRequest request) => ListingData.From(new List<Payment>
    {
        new() { Ref = "P-1", Currency = "EUR", Amount = 10.5, Invoice = "F-1" },
        new() { Ref = "P-2", Currency = "USD", Amount = 4 },
        new() { Ref = "P-3", Currency = "EUR", Amount = 2, Invoice = "F-3" },
    });
}

// ── status-field (3.5): a read-only [Status] property reads as its badge ───────────────────────

public enum ShipmentState { OPEN, SHIPPED, LOST }

[UI("conformance/status-field"), Title("Shipment")]
public class ShipmentStatusForm
{
    public string Ref { get; set; } = "S-1";

    [ReadOnly, Status(StatusType.Warning), StatusMapping("SHIPPED", StatusType.Success), StatusMapping("LOST", StatusType.Danger)]
    public ShipmentState State { get; set; } = ShipmentState.SHIPPED;

    [Status(StatusType.Warning), StatusMapping("SHIPPED", StatusType.Success), StatusMapping("LOST", StatusType.Danger)]
    public ShipmentState Next { get; set; } = ShipmentState.OPEN;
}

// ── lookup-column (3.5): a [Lookup] column draws its label, the id stays the value ─────────────

public class Member
{
    public string Name { get; set; } = "";
    [Lookup] public string TeamId { get; set; } = "";
}

/// <summary>The listing is the lookup's label supplier, as a form's view is: "t-2" is drawn "Billing".</summary>
[UI("conformance/lookup-column"), Title("Members")]
public class MembersListing : IListing<Member>, ILookupLabelSupplier
{
    public ListingData<Member> Search(SearchRequest request) => ListingData.From(new List<Member>
    {
        new() { Name = "Ana", TeamId = "t-2" },
        new() { Name = "Bo", TeamId = "t-9" },
    });

    public string? Label(string fieldName, object id) => Equals(id, "t-2") ? "Billing" : null;
}

// ── bar-cells ───────────────────────────────────────────────────────────────────────────────────

public class TraceSpan
{
    public string Span { get; set; } = "";
    public Bar? Timeline { get; set; }
}

[UI("conformance/bar-cells"), Title("Trace")]
public class TraceListing : IListing<TraceSpan>
{
    public ListingData<TraceSpan> Search(SearchRequest request) => ListingData.From(new List<TraceSpan>
    {
        new() { Span = "checkout", Timeline = new Bar(0, 6300, 6300) },
        new() { Span = "charge-payment", Timeline = new Bar(2593, 3717, 6300, "danger", "+2593 ms · 3.7 s") },
        new() { Span = "progress", Timeline = Bar.Percent(40) },
    });
}

// ── listing-frozen-columns (3.4) ────────────────────────────────────────────────────────────────

public class WideOrder
{
    public string Ref { get; set; } = "";
    [Frozen] public string Customer { get; set; } = "";
    public string City { get; set; } = "";
    [Frozen(FrozenEdge.End)] public double Total { get; set; }
    public string Status { get; set; } = "";
}

[UI("conformance/listing-frozen-columns"), Title("Wide orders")]
public class WideOrdersListing : IListing<WideOrder>
{
    public ListingData<WideOrder> Search(SearchRequest request) => ListingData.From(new List<WideOrder>
    {
        new() { Ref = "O-1", Customer = "Ann", City = "Lyon", Total = 120, Status = "OPEN" },
    });
}

// ── grid-layouts ────────────────────────────────────────────────────────────────────────────────

public class Product
{
    public string Name { get; set; } = "";
    public string Category { get; set; } = "";
    public double Price { get; set; }
}

/// <summary>User-switchable result views: the listing offers table, list and cards
/// (<c>gridLayouts</c>), the first one being the default (<c>gridLayout</c>).</summary>
[UI("conformance/grid-layouts"), Title("Products")]
public class SwitchableProductsListing : IListing<Product>
{
    public ListingData<Product> Search(SearchRequest request) => ListingData.From(new List<Product>
    {
        new() { Name = "Desk", Category = "Furniture", Price = 199 },
        new() { Name = "Lamp", Category = "Lighting", Price = 39 },
    });

    public IReadOnlyList<string> GridLayouts() => ["table", "list", "cards"];
}
