// Two flexible tracks share the available space.
using Mateu.Uidl;

[UI("gallery-columns")]
public class GalleryColumns : IComponentTreeSupplier
{
    public IComponent Component() => new ResponsiveGrid
    {
        Columns = [GridTrack.Fill(), GridTrack.Fill()],
        Gap = "1rem",
        Content = [new Text("Paintings"), new Text("Sculpture")],
    };
}
