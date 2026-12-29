// Open the same route under two mounts.
using Mateu.Uidl;

[UI("several-mounts"), Title("Welcome screens")]
public class SeveralMounts : IComponentTreeSupplier
{
    public IComponent Component() => new VerticalLayout
    {
        Spacing = true,
        Content = [
            new MicroFrontend("/yaml-mount", "/welcome")
                { ConsumedRoute = "" },
            new MicroFrontend("/fed", "/welcome")
                { ConsumedRoute = "" },
        ]
    };
}
