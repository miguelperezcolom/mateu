// One row contains two board items.
using Mateu.Uidl;

[UI("museum-board")]
public class MuseumBoard : IComponentTreeSupplier
{
    public IComponent Component() => new BoardLayout
    {
        Rows = [new BoardLayoutRow
        {
            Content = [
                new BoardLayoutItem { Content = new Text("Admissions"), BoardCols = 1 },
                new BoardLayoutItem { Content = new Text("Loans"), BoardCols = 1 },
            ],
        }],
    };
}
