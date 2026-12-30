// Open the federated console on the Explorer host.
using Mateu.Uidl;

[UI("remote-menu")]
public class RemoteMenuLinks : IComponentTreeSupplier
{
    public IComponent Component() => new VerticalLayout
    {
        Spacing = true,
        Content = [
            new Anchor("Open the federated console — /fed ↗", "/fed") { Target = "_blank" },
            new Text("Deep links into remote screens (the URL stays on this shell)"),
            new Anchor("/fed/inventory/stock (Java remote) ↗", "/fed/inventory/stock") { Target = "_blank" },
            new Anchor("/fed/orders/order/o-2 (YAML remote, with a path param) ↗", "/fed/orders/order/o-2") { Target = "_blank" },
            new Anchor("/fed/help/faq (static bundle) ↗", "/fed/help/faq") { Target = "_blank" },
        ]
    };
}
