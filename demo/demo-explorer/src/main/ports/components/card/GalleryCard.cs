// The content slot holds the work on display.
using Mateu.Uidl;

[UI("gallery-card")]
public class GalleryCard : IComponentTreeSupplier
{
    public IComponent Component() => new Card
    {
        Content = new Text("Sunflowers — Room 12"),
    };
}
