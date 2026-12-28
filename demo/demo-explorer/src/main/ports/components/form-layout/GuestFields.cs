// Two columns keep the guest and room side by side.
using Mateu.Uidl;

[UI("guest-fields"), Title("Registration"), FormLayout(Columns = 2)]
public class GuestFields
{
    public string Guest { get; set; } = "Ada Lovelace";

    public string Room { get; set; } = "102";
}
