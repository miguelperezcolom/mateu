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
