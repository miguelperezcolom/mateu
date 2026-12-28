// The C# twin (Mateu.NET): a [Toolbar] method is a button that runs it.
using Mateu.Uidl;

[UI("declared-buttons"), Title("Buttons")]
public class DeclaredButtons
{
    [Toolbar(ButtonStyle = "primary", Order = 1)]
    public Message SayHello() => Message.Success($"Hello! It is {DateTime.Now:HH:mm:ss}");

    [Toolbar(ButtonColor = "warning", Order = 2)]
    public Message WarnMe() => Message.Warning("This is a warning toast");

    [Toolbar(ButtonColor = "error", Order = 3)]
    public Message Fail() => Message.Error("Errors stay until you close them");

    [Toolbar(Group = "save", GroupPrimary = true, ButtonStyle = "primary", Order = 4)]
    public Message Save() => Message.Success("Saved");

    [Toolbar(Group = "save", Order = 5)]
    public Message SaveAsDraft() => Message.Success("Saved as a draft");

    [Toolbar("CSV", Group = "Export", Order = 6)]
    public Message ExportCsv() => Message.Success("Exported to CSV");

    [Toolbar("PDF", Group = "Export", Order = 7)]
    public Message ExportPdf() => Message.Success("Exported to PDF");
}
