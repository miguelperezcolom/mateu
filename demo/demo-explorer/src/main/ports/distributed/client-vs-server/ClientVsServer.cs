// Compare a browser request with fast, slow and offline server requests.
using Mateu.Uidl;

[UI("client-vs-server"), Title("Client resolution")]
public class ClientVsServer : IComponentTreeSupplier
{
    public IComponent Component() => new VerticalLayout
    {
        Spacing = true,
        Content = [
            new MicroFrontend("http://localhost:8641/mf-fast", "")
                { ConsumedRoute = "_empty" },
            new MicroFrontend("http://localhost:8641/mf-fast", "")
                { ConsumedRoute = "_empty", Resolve = Resolve.Server },
            new MicroFrontend("http://localhost:8641/mf-slow", "")
                { ConsumedRoute = "_empty", Resolve = Resolve.Server, TimeoutMs = 300 },
            new MicroFrontend("http://127.0.0.1:59999/remote-down", "")
                { ConsumedRoute = "_empty", Resolve = Resolve.Server },
        ]
    };
}

// In Program.cs: builder.Services.AddSingleton<IRemoteCatalogSupplier, ClientVsServerRemotes>();
public class ClientVsServerRemotes : IRemoteCatalogSupplier
{
    public IReadOnlyList<RemoteDescriptor> Remotes() => [
        new("mf-fast", "http://localhost:8641/mf-fast", 300, "none"),
        new("mf-slow", "http://localhost:8641/mf-slow", 300, "none"),
        new("remote-down", "http://127.0.0.1:59999/remote-down", 300, "none"),
    ];
}
