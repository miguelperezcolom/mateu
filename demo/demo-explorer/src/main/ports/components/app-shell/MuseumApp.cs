// The mount declares two menu entries for the museum.
using Mateu.Uidl;

[UI("museum-app"), App("City Museum")]
public class MuseumApp
{
    [MenuItem("Collection")]
    public Collection Collection() => new();

    [MenuItem("Visitors")]
    public Visitors Visitors() => new();
}

public class Collection
{
    public string Artwork { get; set; } = "Sunflowers";
}

public class Visitors
{
    public int Count { get; set; } = 42;
}
