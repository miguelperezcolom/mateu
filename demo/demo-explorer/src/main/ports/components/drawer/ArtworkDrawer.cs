// The toolbar action opens a drawer.
using Mateu.Uidl;

[UI("artwork-drawer"), Title("Collection")]
public class ArtworkDrawer
{
    [Toolbar("Show details")]
    public Drawer ShowDetails() => new Drawer
    {
        HeaderTitle = "The Starry Night",
        Content = new Text("Vincent van Gogh, June 1889."),
    };
}
