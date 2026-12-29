// Supply the state and actions for collection-detail-page in routes.yaml.
using Mateu.Uidl;

[UI]
public class ArtistRecord : IPostHydrationHandler
{
    public string? Id { get; set; }
    public string? Name { get; set; }
    public string? Nationality { get; set; }
    public string? Lived { get; set; }
    public int Works { get; set; } = 0;
    public string? Bio { get; set; }

    public void OnHydrated()
    {
        switch (Id)
        {
            case "monet":
                (Name, Nationality, Lived, Works, Bio) = ("Claude Monet", "French", "1840–1926", 14,
                    "Founder of Impressionism; painted the water lilies of Giverny for thirty years.");
                break;
            case "hokusai":
                (Name, Nationality, Lived, Works, Bio) = ("Katsushika Hokusai", "Japanese", "1760–1849", 9,
                    "Ukiyo-e master, best known for the Thirty-six Views of Mount Fuji.");
                break;
            case "kahlo":
                (Name, Nationality, Lived, Works, Bio) = ("Frida Kahlo", "Mexican", "1907–1954", 3,
                    "Self-portraits that mix Mexican folk art with surrealism.");
                break;
            case "durer":
                (Name, Nationality, Lived, Works, Bio) = ("Albrecht Dürer", "German", "1471–1528", 22,
                    "Painter and printmaker of the Northern Renaissance.");
                break;
        }
    }
}
