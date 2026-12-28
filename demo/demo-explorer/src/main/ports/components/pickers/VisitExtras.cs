// The picker updates the total as extras are selected.
using Mateu.Uidl;

[UI("visit-extras")]
public class VisitExtras : IComponentTreeSupplier
{
    public IComponent Component() => new AddOnPicker
    {
        Currency = "€", TotalLabel = "Extras",
        Items = [
            new AddOn { Id = "audio", Title = "Audio guide", Price = 5 },
            new AddOn { Id = "book", Title = "Catalogue", Price = 18 },
        ],
    };
}
