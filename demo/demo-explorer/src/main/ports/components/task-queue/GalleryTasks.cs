// The selected task belongs to the Today group.
using Mateu.Uidl;

[UI("gallery-tasks")]
public class GalleryTasks : IComponentTreeSupplier
{
    public IComponent Component() => new TaskQueue
    {
        Groups = [new QueueGroup
        {
            Label = "Today",
            Items = [
                new QueueItem { Id = "1", Title = "Frame the print", Selected = true },
                new QueueItem { Id = "2", Title = "Check lighting" },
            ],
        }],
    };
}
