// Compare content alone, compact actions and the page header.
using Mateu.Uidl;

[UI("embedded-chrome"), Title("Page headers")]
public class EmbeddedChromes : IComponentTreeSupplier
{
    public IComponent Component() => new VerticalLayout
    {
        Spacing = true,
        Content = [
            new MicroFrontend("http://localhost:8641/mf-page", "")
                { ConsumedRoute = "_empty", Resolve = Resolve.Server, Chrome = EmbeddedChrome.None },
            new MicroFrontend("http://localhost:8641/mf-page", "")
                { ConsumedRoute = "_empty", Resolve = Resolve.Server, Chrome = EmbeddedChrome.Compact },
            new MicroFrontend("http://localhost:8641/mf-page", "")
                { ConsumedRoute = "_empty", Resolve = Resolve.Server, Chrome = EmbeddedChrome.Page },
        ]
    };
}

// In Program.cs: builder.Services.AddSingleton<IRemoteCatalogSupplier, EmbeddedChromesRemotes>();
public class EmbeddedChromesRemotes : IRemoteCatalogSupplier
{
    public IReadOnlyList<RemoteDescriptor> Remotes() => [
        new("mf-page", "http://localhost:8641/mf-page", 300, "none"),
    ];
}
