// The embedded form keeps its own guest field.
using Mateu.Uidl;

public class Guest
{
    public string Name { get; set; } = "Ada";
}

[UI("gallery-host")]
public class GalleryHost : IComponentTreeSupplier
{
    public IComponent Component() => new EmbeddedView(new Guest());
}
