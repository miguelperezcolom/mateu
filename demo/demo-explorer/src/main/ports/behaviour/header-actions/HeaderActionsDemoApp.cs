// Dispatch Sync and the two Export menu items from the header.
using Mateu.Uidl;

[UI("welcome"), Title("Header actions"), ReadOnly]
public class Welcome
{
    public string Hint { get; set; } = "Use Sync and the Export menu on the app header above.";
}

[UI("header-actions"), App("Header actions demo")]
public class HeaderActionsDemoApp : IAppActionsSupplier
{
    [MenuItem("Welcome")] public Welcome Welcome() => new();

    public IReadOnlyList<AppHeaderAction> AppActions() =>
    [
        new("syncNow", "Sync", "vaadin:refresh"),
        AppHeaderAction.Menu("Export", "vaadin:download",
            [new("exportPdf", "As PDF"), new("exportCsv", "As CSV")]),
    ];

    public Message SyncNow() => new("Synced with the server");
    public Message ExportPdf() => new("Exported as PDF");
    public Message ExportCsv() => new("Exported as CSV");
}
