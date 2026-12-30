// The toolbar action opens a dialog with its own close button.
using Mateu.Uidl;

[UI("artwork-details"), Title("Collection")]
public class ArtworkDetails
{
    [Toolbar("Show details")]
    public Dialog ShowDetails() => new Dialog
    {
        HeaderTitle = "The Starry Night",
        Content = new Text("Vincent van Gogh, June 1889."),
        CloseButtonOnHeader = true,
    };
}
