// Tab to the button after following the skip link.
using Mateu.Uidl;

[UI("skip-link"), Title("Skip the menu")]
public class Landmarks
{
    [Button] public Message IAmInTheContent() => new("You reached the content");
}
