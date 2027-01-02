// Each value in the series belongs to the label at the same position.
using Mateu.Uidl;

[UI("weekly-visits")]
public class WeeklyVisits : IComponentTreeSupplier
{
    public IComponent Component() => new Chart
    {
        ChartType = "bar",
        ChartData = new ChartData
        {
            Labels = ["Mon", "Tue", "Wed"],
            Datasets = [new ChartDataset { Label = "Visitors", Data = [120, 165, 140] }],
        },
    };
}
