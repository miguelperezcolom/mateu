// The status colour distinguishes open incidents from work in progress.
using Mateu.Uidl;

[UI("incidents")]
public class Incidents : IComponentTreeSupplier
{
    public IComponent Component() => new StatusList
    {
        Items =
        [
            new StatusItem
            {
                Id = "305", Title = "Room 305 — air conditioning", Description = "Reported 08:40",
                Status = "Open", StatusColor = "error",
            },
            new StatusItem
            {
                Id = "118", Title = "Room 118 — leaking tap", Description = "Plumber on the way",
                Status = "In progress", StatusColor = "warning",
            },
        ],
    };
}
