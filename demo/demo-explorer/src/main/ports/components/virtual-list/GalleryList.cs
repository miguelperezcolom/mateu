// A virtual list takes a page of components.
using Mateu.Uidl;

[UI("gallery-list")]
public class GalleryList : IComponentTreeSupplier
{
    public IComponent Component() => new VirtualList
    {
        Content = [new Text("Sunflowers"), new Text("Water Lilies")],
        Style = "height: 12rem;",
    };
}
