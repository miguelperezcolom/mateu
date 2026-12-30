// This destination accepts rows of the artwork drag type.
using Mateu.Uidl;

[UI("loan-crate")]
public class LoanCrate : IComponentTreeSupplier
{
    public IComponent Component() => new DropZone
    {
        Accept = "artwork", Title = "Crate 1", Subtitle = "Paris",
    };
}
