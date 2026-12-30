// Build the last breadcrumb from the invoice number and guest.
using Mateu.Core;
using Mateu.Uidl;

[ReadOnly]
public class InvoicePage : ITitleSupplier, IBreadcrumbsSupplier
{
    public string Id { get; set; } = "";
    public string Guest { get; set; } = "Ada Lovelace";
    public string Total { get; set; } = "€ 1,240";

    public string Title() => $"Invoice {Id}";

    public IReadOnlyList<Breadcrumb> Breadcrumbs() =>
    [
        new("Behaviour", "/behaviour/overview"),
        new("Breadcrumbs", "/behaviour/navigation/breadcrumb-trail"),
        new($"Invoice {Id} · {Guest}", "")
    ];
}

public class InvoiceRoutes : IRouteEntrySupplier
{
    public IReadOnlyList<RouteEntry> Routes() =>
        [RouteEntry.Of("x/behaviour/breadcrumbs/invoices/:id", typeof(InvoicePage).FullName)];
}
