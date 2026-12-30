// Load the Explorer demo from the same origin.
using Mateu.Uidl;

[UI("session-expiry")]
public class SessionExpiryIsland : IComponentTreeSupplier
{
    public IComponent Component() => new MicroFrontend(
        "/apps/session-expiry", "") { ConsumedRoute = "_empty" };
}
