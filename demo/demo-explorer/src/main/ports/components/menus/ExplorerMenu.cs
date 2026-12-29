// The menu links to two visualisation entries in the Explorer.
using Mateu.Uidl;

[UI("explorer-menu")]
public class ExplorerMenu : IComponentTreeSupplier
{
    public IComponent Component() => new MenuBar
    {
        Options =
        [
            new MenuOption("Calendar") { Path = "/components/visualisation/calendar" },
            new MenuOption("Gantt") { Path = "/components/visualisation/gantt" },
        ],
    };
}
