// Save a contact in a drawer and send its name back to the parent.
using Mateu.Dtos;
using Mateu.Uidl;

[UI("close-with-result"), Title("Contacts"), SubscribeTo("contact-saved", "contactSaved")]
public class ContactsPage
{
    [PlainText] public string LastSaved { get; set; } = "nobody yet";
    [PlainText] public int Contacts { get; set; }
    [Hidden] public string Name { get; set; } = "";

    [Button("Add contact")]
    public Drawer AddContact() => new()
    {
        HeaderTitle = "New contact", Subtitle = "Save sends the result back to the page",
        Content = new VerticalLayout { Content = [
            new FormField { FieldId = "name", Label = "Name" },
            new Button("Save", "saveContact"), new Button("Check duplicates", "checkDuplicates")
        ] }
    };

    [Action] public Dialog CheckDuplicates() => new()
    {
        HeaderTitle = "Possible duplicates", CloseButtonOnHeader = true,
        Content = new Text("No contact with that name — it is safe to save.")
    };

    [Action] public UICommandDto SaveContact() =>
        UICommandDto.CloseModal("contact-saved", new { name = Name });

    [Action] public ContactsPage ContactSaved(RunActionRqDto rq)
    {
        LastSaved = rq.Parameters["name"]?.ToString() ?? "";
        Contacts++;
        return this;
    }
}
