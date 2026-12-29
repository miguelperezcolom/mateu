// The work appears beside its gallery.
using Mateu.Uidl;

[UI("gallery-split")]
public class GallerySplit : IComponentTreeSupplier
{
    public IComponent Component() => new SplitLayout(
        new Text("Gallery 1"), new Text("Sunflowers"));
}
