// Compare the three identity echo views on the demo service.
using Mateu.Uidl;

[UI("identity-across-remotes"), Title("Identity echo")]
public class IdentityAcrossRemotes : IComponentTreeSupplier
{
    public IComponent Component() => new VerticalLayout
    {
        Spacing = true,
        Content = [
            new MicroFrontend("http://localhost:8641/id-forward", "")
                { ConsumedRoute = "_empty", Resolve = Resolve.Server },
            new MicroFrontend("http://localhost:8641/id-none", "")
                { ConsumedRoute = "_empty", Resolve = Resolve.Server },
            new MicroFrontend("http://localhost:8641/id-custom", "")
                { ConsumedRoute = "_empty", Resolve = Resolve.Server },
        ]
    };
}

// In Program.cs: builder.Services.AddSingleton<IRemoteCatalogSupplier, IdentityAcrossRemotesRemotes>();
public class IdentityAcrossRemotesRemotes : IRemoteCatalogSupplier
{
    public IReadOnlyList<RemoteDescriptor> Remotes() => [
        new("id-forward", "http://localhost:8641/id-forward", 300, "forward-authorization"),
        new("id-none", "http://localhost:8641/id-none", 300, "none"),
        new("id-custom", "http://localhost:8641/id-custom", 300, "none"),
    ];
}
