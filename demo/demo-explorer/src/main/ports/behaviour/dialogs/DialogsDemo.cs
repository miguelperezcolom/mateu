// Open a dialog, confirm a destructive action and choose whether to publish.
using Mateu.Uidl;

[UI("ask-user"), Title("Ask the user")]
public class DialogsDemo
{
    [PlainText] public string LastAnswer { get; set; } = "nothing yet";

    [Button("Open dialog")]
    public Dialog OpenDialog() => new()
    {
        HeaderTitle = "Opening hours", Width = "24rem", CloseButtonOnHeader = true,
        Content = new Text("Monday to Friday, 9:00 – 18:00. Closed on public holidays.")
    };

    [Button("Empty trash"), ActionOptions(ConfirmationRequired = true,
        ConfirmationTitle = "Empty the trash", ConfirmationMessage = "Everything in the trash is deleted for good.",
        ConfirmationText = "Empty it", ConfirmationDenialText = "Keep it")]
    public Message EmptyTrash() => new("The trash is empty", MessageVariant.Success);

    [Button("Publish")]
    public ConfirmDialog Publish() => new()
    {
        Header = "Publish the article?", Content = new Text("Publish now, or keep it as a draft."),
        CanCancel = true, CanReject = true, ConfirmText = "Publish", RejectText = "Keep as draft",
        ConfirmActionId = "published", RejectActionId = "keptAsDraft"
    };

    [Action] public DialogsDemo Published() { LastAnswer = "published"; return this; }
    [Action] public DialogsDemo KeptAsDraft() { LastAnswer = "kept as draft"; return this; }
}
