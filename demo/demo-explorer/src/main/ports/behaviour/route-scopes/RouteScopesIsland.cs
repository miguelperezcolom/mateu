// Cycle through the eight planet routes declared in routes.yaml.
using Mateu.Uidl;

[UI("route-scopes")]
public class RouteScopesIsland : IComponentTreeSupplier
{
    public int PlanetId { get; set; } = 1;

    public IComponent Component() => new VerticalLayout { Content = [
        new HorizontalLayout { Spacing = true, Content = [
            new Button("‹ Previous planet", "previous"), new Button("Next planet ›", "next")
        ] },
        new MicroFrontend("", "/x/behaviour/route-scopes/planets/" + PlanetId)
    ] };

    [Action] public RouteScopesIsland Previous() { PlanetId = PlanetId <= 1 ? 8 : PlanetId - 1; return this; }
    [Action] public RouteScopesIsland Next() { PlanetId = PlanetId >= 8 ? 1 : PlanetId + 1; return this; }
}
