// The page header shows the route back to the home page.
using Mateu.Uidl;

[UI("artwork-trail-page"), Title("Sunflowers"), Breadcrumb("Home", "/home")]
public class ArtworkTrailPage
{
    public string Room { get; set; } = "Room 12";
}
