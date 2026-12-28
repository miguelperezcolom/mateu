// The action changes one number and refreshes the page.
using Mateu.Uidl;

[UI("guest-count"), Title("Visitors")]
public class GuestCount
{
    public int Count { get; set; }

    [Toolbar]
    public GuestCount Arrive()
    {
        Count++;
        return this;
    }
}
