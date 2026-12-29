// Keep the stock page open while the inventory service restarts.
using Mateu.Uidl;

[UI("version-skew"), Title("Stock monitor")]
public class VersionSkew : IComponentTreeSupplier
{
    public IComponent Component() => new VerticalLayout
    {
        Spacing = true,
        Content = [
            new MicroFrontend("http://localhost:8641/inventory", "/stock")
                { ConsumedRoute = "" },
        ]
    };
}
