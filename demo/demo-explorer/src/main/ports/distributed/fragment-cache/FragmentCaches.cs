// Compare the uncached, per-user and shared counters.
using Mateu.Uidl;

[UI("fragment-cache"), Title("Cache policies")]
public class FragmentCaches : IComponentTreeSupplier
{
    public IComponent Component() => new VerticalLayout
    {
        Spacing = true,
        Content = [
            new MicroFrontend("http://localhost:8641/mf-uncached", "")
                { ConsumedRoute = "_empty", Resolve = Resolve.Server },
            new MicroFrontend("http://localhost:8641/mf-cached-user", "")
                { ConsumedRoute = "_empty", Resolve = Resolve.Server },
            new MicroFrontend("http://localhost:8641/mf-cached-shared", "")
                { ConsumedRoute = "_empty", Resolve = Resolve.Server },
        ]
    };
}

// In Program.cs: builder.Services.AddSingleton<IRemoteCatalogSupplier, FragmentCachesRemotes>();
public class FragmentCachesRemotes : IRemoteCatalogSupplier
{
    public IReadOnlyList<RemoteDescriptor> Remotes() => [
        new("mf-uncached", "http://localhost:8641/mf-uncached", 300, "none"),
        new("mf-cached-user", "http://localhost:8641/mf-cached-user", 300, "none"),
        new("mf-cached-shared", "http://localhost:8641/mf-cached-shared", 300, "none"),
    ];
}
