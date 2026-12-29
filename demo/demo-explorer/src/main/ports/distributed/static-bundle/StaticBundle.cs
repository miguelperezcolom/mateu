// Open the Help Center on the local file server.
using Mateu.Uidl;

[UI("static-bundle")]
public class StaticBundle : IComponentTreeSupplier
{
    public IComponent Component() => new VerticalLayout
    {
        Spacing = true,
        Content = [
            new Text("Served by a 40-line Node file server standing in for a CDN — no Mateu, no Java behind it."),
            new Anchor("Open the bundle ↗", "http://localhost:8643/") { Target = "_blank" },
            new Anchor("Deep link: /contact ↗", "http://localhost:8643/contact") { Target = "_blank" },
            new Anchor("Its manifest.json ↗", "http://localhost:8643/manifest.json") { Target = "_blank" },
        ]
    };
}
