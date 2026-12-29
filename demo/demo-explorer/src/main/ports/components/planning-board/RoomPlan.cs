// The booking names its room by resource id.
using Mateu.Uidl;

[UI("room-plan")]
public class RoomPlan : IComponentTreeSupplier
{
    public IComponent Component() => new PlanningBoard
    {
        From = new System.DateOnly(2026, 11, 1), To = new System.DateOnly(2026, 11, 7),
        Resources = [new PlanningResource { Id = "102", Label = "Room 102", Group = "Deluxe" }],
        Blocks = [new PlanningBlock
        {
            Id = "b1", ResourceId = "102", Label = "Ada",
            Start = new System.DateOnly(2026, 11, 2), End = new System.DateOnly(2026, 11, 4),
        }],
    };
}
