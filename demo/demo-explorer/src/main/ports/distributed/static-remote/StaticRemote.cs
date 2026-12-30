// Open the federated console on the Explorer host.
using Mateu.Uidl;

[UI("static-remote")]
public class StaticRemote : IComponentTreeSupplier
{
    public IComponent Component() => new VerticalLayout
    {
        Spacing = true,
        Content = [
            new Text("In the console, open Help Center: the browser reads the bundle's manifest.json and answers every load of the section from it — no request reaches any server but the file host."),
            new Anchor("/fed/help/faq ↗", "/fed/help/faq") { Target = "_blank" },
            new Anchor("/fed/help/contact ↗", "/fed/help/contact") { Target = "_blank" },
        ]
    };
}
