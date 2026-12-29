// Two cells follow the same order as the day columns.
using Mateu.Uidl;

[UI("daily-sales")]
public class DailySales : IComponentTreeSupplier
{
    public IComponent Component() => new MatrixGrid
    {
        Columns = [new MatrixColumn("mon", "Mon"), new MatrixColumn("tue", "Tue")],
        Sections = [new MatrixSection
        {
            Id = "tickets", Title = "Tickets",
            Rows = [new MatrixRow("sold", "Sold") { Cells = [new MatrixCell("120"), new MatrixCell("95")] }],
        }],
    };
}
