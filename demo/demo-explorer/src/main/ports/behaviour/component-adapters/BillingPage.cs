// Issue an invoice for the selected billing account.
using Mateu.Uidl;

public class Invoice
{
    public string Number { get; set; } = "INV-2026-0042";
    public string Customer { get; set; } = "Bodegas Riojanas S.A.";
    public int Lines { get; set; } = 12;
    public double Total { get; set; } = 1450.75;
    public Message Issue() => new($"Issued {Number} to {Customer} · {Lines} lines · {Total}", MessageVariant.Success);
}

public class InvoiceAdapter : ComponentAdapter<Invoice>
{
    public override AdaptedView Adapt(Invoice i) => new(
        [
            new FormField { FieldId = "number", Label = "Number" },
            new FormField { FieldId = "customer", Label = "Customer" },
            new FormField { FieldId = "lines", Label = "Lines", DataType = "integer" },
            new FormField { FieldId = "total", Label = "Total (€)", DataType = "number" },
            new Button("Issue invoice", "issue")
        ],
        new Dictionary<string, object?> {
            ["number"] = i.Number, ["customer"] = i.Customer, ["lines"] = i.Lines, ["total"] = i.Total
        }, Actions: ["issue"]);

    public override Invoice Deserialize(IReadOnlyDictionary<string, object?> state)
    {
        var i = new Invoice();
        if (state.TryGetValue("number", out var n)) i.Number = n?.ToString() ?? "";
        if (state.TryGetValue("customer", out var c)) i.Customer = c?.ToString() ?? "";
        if (state.TryGetValue("lines", out var l) && int.TryParse(l?.ToString(), out var lines)) i.Lines = lines;
        if (state.TryGetValue("total", out var t))
            i.Total = double.Parse(t!.ToString()!, System.Globalization.CultureInfo.InvariantCulture);
        return i;
    }
}

[UI("component-adapters"), Title("Billing")]
public class BillingPage
{
    [PlainText] public string Account { get; set; } = "ACC-7781 · Bodegas Riojanas";
    public Invoice Invoice { get; set; } = new();
}
