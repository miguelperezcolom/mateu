// The director is the root and the curator reports to her.
using Mateu.Uidl;

[UI("museum-staff")]
public class MuseumStaff : IComponentTreeSupplier
{
    public IComponent Component() => new OrgChart
    {
        Root = new OrgNode
        {
            Id = "1", Title = "Ada", Subtitle = "Director",
            Children = [new OrgNode { Id = "2", Title = "Sam", Subtitle = "Curator" }],
        },
    };
}
