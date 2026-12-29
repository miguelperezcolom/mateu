// Search for a customer or an order from the app palette.
using Mateu.Uidl;

[UI("/customers"), Title("Customers"), ReadOnly]
public class Customers { public string Hint { get; set; } = "Press Ctrl+K (⌘K on a Mac) and type 'acme' or 'order'."; }

[UI("/orders"), Title("Orders"), ReadOnly]
public class Orders { public string Hint { get; set; } = "You arrived here from the palette (or the menu)."; }

[App("Global search demo")]
public class GlobalSearchDemoApp : IGlobalSearchSupplier
{
    [MenuItem("Customers")] public Customers OpenCustomers() => new();
    [MenuItem("Orders")] public Orders OpenOrders() => new();

    public IReadOnlyList<GlobalSearchResult> GlobalSearch(string searchText) => new[]
    {
        new GlobalSearchResult("Acme Corp", "Customer since 2019", "/customers", "Customers"),
        new GlobalSearchResult("Globex", "Customer since 2022", "/customers", "Customers"),
        new GlobalSearchResult("Order 1042", "Acme Corp — 3 items", "/orders", "Orders"),
        new GlobalSearchResult("Order 1043", "Globex — 1 item", "/orders", "Orders"),
    }.Where(r => (r.Label + " " + r.Description).Contains(searchText ?? "", StringComparison.OrdinalIgnoreCase)).ToList();
}
