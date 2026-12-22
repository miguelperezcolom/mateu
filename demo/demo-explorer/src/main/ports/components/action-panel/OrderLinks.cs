// The C# twin (Mateu.NET): the action panel drawn inline as a record page's link cloud; each link
// runs the method named by its ActionId — Notes and Payments open a drawer.
using Mateu.Uidl;

[UI("order-links")]
public class OrderLinks : IComponentTreeSupplier
{
    public IComponent Component() => new VerticalLayout
    {
        Content =
        [
            new Text("Order 1042 · Northwind Traders · 3 lines · 1,284.00 EUR"),
            new ActionPanel
            {
                Id = "related",
                Label = "Related",
                Inline = true,
                Columns = 3,
                HideUnpopulatedToggle = true,
                Categories =
                [
                    new ActionPanelCategory("Activity")
                    {
                        Actions = [Item("Notes", "notes", 3), Item("Changes", "changes", 5), Item("Tasks", "tasks", null)],
                    },
                    new ActionPanelCategory("Billing")
                    {
                        Actions = [Item("Payments", "payments", 12), Item("Invoices", "invoices", 2), Item("Refunds", "refunds", null)],
                    },
                    new ActionPanelCategory("Shipping")
                    {
                        Actions = [Item("Shipments", "shipments", 1), Item("Returns", "returns", null), Item("Documents", "documents", null)],
                    },
                ],
            },
        ],
    };

    private static ActionPanelItem Item(string label, string actionId, int? count) =>
        new(label, actionId) { Parameters = new Dictionary<string, object?> { ["order"] = "1042" }, Count = count };

    [Action]
    public Drawer Notes() => new()
    {
        HeaderTitle = "Notes · order 1042",
        Content = new Text("3 notes: call before delivery; gift wrap; invoice to head office."),
    };

    [Action]
    public Drawer Payments() => new() { HeaderTitle = "Payments · order 1042", Content = new Text("12 payments, 1,284.00 EUR in total.") };

    [Action] public Message Changes() => new("5 changes since the order was placed.");
}
