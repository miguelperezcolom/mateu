// Spacing separates the two labels in a row.
using Mateu.Uidl;

[UI("room-labels")]
public class RoomLabels : IComponentTreeSupplier
{
    public IComponent Component() => new HorizontalLayout
    {
        Spacing = true,
        Content = [new Text("Room 12"), new Text("Sunflowers")],
    };
}
