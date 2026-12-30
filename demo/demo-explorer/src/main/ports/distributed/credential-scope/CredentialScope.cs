// Show the public echo outside the federated menu.
using Mateu.Uidl;

[UI("credential-scope"), Title("Public echo")]
public class CredentialScope : IComponentTreeSupplier
{
    public IComponent Component() => new VerticalLayout
    {
        Spacing = true,
        Content = [
            new MicroFrontend("http://localhost:8641/id-none", "")
                { ConsumedRoute = "_empty" },
        ]
    };
}
