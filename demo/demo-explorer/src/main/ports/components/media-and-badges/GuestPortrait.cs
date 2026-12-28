// The avatar appears in the page header.
using Mateu.Uidl;

[UI("guest-portrait"), Title("Guest")]
public class GuestPortrait
{
    [Avatar]
    public IComponent Avatar { get; set; } = new Mateu.Uidl.Avatar { Name = "Ada Lovelace" };

    public string Room { get; set; } = "102";
}
