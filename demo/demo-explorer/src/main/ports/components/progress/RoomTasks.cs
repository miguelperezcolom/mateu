// The scale counts completed tasks out of three.
using Mateu.Uidl;

[UI("room-tasks")]
public class RoomTasks : IComponentTreeSupplier
{
    public IComponent Component() => new ProgressBar
    {
        Min = 0, Max = 3, Value = 2,
        Text = "2 of 3 tasks done",
    };
}
