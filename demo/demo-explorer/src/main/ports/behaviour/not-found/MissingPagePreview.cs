// Render an explicit missing-room page with a way back.
using Mateu.Uidl;

[UI("not-found")]
public class MissingPagePreview : IComponentTreeSupplier
{
    public IComponent Component() => new NotFound
    {
        Title = "Room not found", Message = "No such room.",
        BackLabel = "Rooms", BackRoute = "/x/behaviour/row-route"
    };
}
