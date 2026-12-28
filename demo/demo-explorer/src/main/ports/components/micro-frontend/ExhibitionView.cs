// A relative route loads another page from this Explorer.
using Mateu.Uidl;

[UI("exhibition-view")]
public class ExhibitionView : IComponentTreeSupplier
{
    public IComponent Component() => new MicroFrontend(
        "", "/x/components/micro-frontend/exhibition");
}
