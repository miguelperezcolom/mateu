// Open the federated console on the Explorer host.
using Mateu.Uidl;

[UI("route-collisions")]
public class RouteCollisions : IComponentTreeSupplier
{
    public IComponent Component() => new VerticalLayout
    {
        Spacing = true,
        Content = [
            new Text("Open the console with the browser's developer tools open, and look for the warning about the route 'about'."),
            new Anchor("Open the federated console — /fed ↗", "/fed") { Target = "_blank" },
        ]
    };
}
