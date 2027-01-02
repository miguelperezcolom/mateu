// Each value in the series belongs to the label at the same position.
using Mateu.Dtos;
using Mateu.Uidl;

[UI("weekly-visits")]
public class WeeklyVisits : IComponentTreeSupplier
{
    public IComponent Component() => new Chart
    {
        ChartType = "bar",
        ActionId = "visits",
        ChartData = new ChartData
        {
            Labels = ["Mon", "Tue", "Wed"],
            Datasets = [new ChartDataset { Label = "Visitors", Data = [120, 165, 140] }],
        },
    };

    // A bar was pressed: the chart says which one.
    [Action]
    public Message Visits(RunActionRqDto rq) =>
        Message.Success($"{rq.Parameters["_label"]}: {rq.Parameters["_value"]} visitors");
}
