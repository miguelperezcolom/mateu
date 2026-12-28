// Each message pairs a visitor name with the text they wrote.
using Mateu.Uidl;

[UI("visitor-messages")]
public class VisitorMessages : IComponentTreeSupplier
{
    public IComponent Component() => new MessageList
    {
        Items =
        [
            new MessageListItem("Wonderful tour!", "Ada"),
            new MessageListItem("Thank you!", "Sam"),
        ],
    };
}
