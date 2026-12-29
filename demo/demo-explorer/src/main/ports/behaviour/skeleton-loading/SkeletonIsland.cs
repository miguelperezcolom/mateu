// Load the Explorer demo from the same origin.
using Mateu.Uidl;

[UI("skeleton-loading")]
public class SkeletonIsland : IComponentTreeSupplier
{
    public IComponent Component() => new MicroFrontend(
        "", "/x/behaviour/skeleton-loading/slow");
}
