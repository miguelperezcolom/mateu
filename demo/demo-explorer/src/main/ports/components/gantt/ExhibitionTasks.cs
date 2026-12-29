// The dates set the length of each bar and progress fills a percentage of it.
using Mateu.Uidl;

[UI("exhibition-tasks")]
public class ExhibitionTasks : IComponentTreeSupplier
{
    public IComponent Component() => new Gantt
    {
        Tasks =
        [
            new GanttTask
            {
                Id = "t1", Title = "Select the works", Progress = 100,
                Start = new System.DateOnly(2026, 10, 1), End = new System.DateOnly(2026, 10, 20),
            },
            new GanttTask
            {
                Id = "t2", Title = "Negotiate the loans", Progress = 70,
                Start = new System.DateOnly(2026, 10, 10), End = new System.DateOnly(2026, 11, 15),
            },
        ],
    };
}
