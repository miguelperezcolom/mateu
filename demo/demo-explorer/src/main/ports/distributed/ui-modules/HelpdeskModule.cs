// Embed the helpdesk module mounted by the Java service.
using Mateu.Uidl;

[UI("ui-modules"), Title("Helpdesk module")]
public class HelpdeskModule : IComponentTreeSupplier
{
    public IComponent Component() => new VerticalLayout
    {
        Spacing = true,
        Content = [
            new MicroFrontend("http://localhost:8641/helpdesk", "")
                { ConsumedRoute = "_empty" },
        ]
    };
}
