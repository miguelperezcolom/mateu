// Load the inventory page that imports its own custom element.
using Mateu.Uidl;

[UI("remote-element-imports"), Title("Remote element")]
public class RemoteElement : IComponentTreeSupplier
{
    public IComponent Component() => new VerticalLayout
    {
        Spacing = true,
        Content = [
            new MicroFrontend("http://localhost:8641/inventory", "/element")
                { ConsumedRoute = "" },
        ]
    };
}
