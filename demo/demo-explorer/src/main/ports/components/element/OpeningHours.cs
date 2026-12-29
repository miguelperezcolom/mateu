// A standard HTML tag displays plain text.
using Mateu.Uidl;

[UI("opening-hours")]
public class OpeningHours : IComponentTreeSupplier
{
    public IComponent Component() => new Element("strong")
    {
        Content = "Open until 18:00",
    };
}
