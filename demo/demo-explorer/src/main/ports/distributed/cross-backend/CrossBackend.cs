// Embed the sales report from the Python service.
using Mateu.Uidl;

[UI("cross-backend"), Title("Sales reports")]
public class CrossBackend : IComponentTreeSupplier
{
    public IComponent Component() => new VerticalLayout
    {
        Spacing = true,
        Content = [
            new MicroFrontend("http://localhost:8644", "/reports/sales")
                { ConsumedRoute = "" },
        ]
    };
}
